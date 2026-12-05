import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {fitnessStatuses,fitnessUnits,validFitnessValue,type FitnessResult} from '@/features/sports/lib/sports-fitness';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

type Action = 'create'|'edit'|'save_results';

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function text(value:unknown,max:number) {
  if (typeof value!=='string') return null;
  const trimmed=value.trim();
  return trimmed.length>0 && trimmed.length<=max && !/[\u0000-\u001f\u007f]/.test(trimmed)?trimmed:null;
}

function fitnessError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'A test with this name already exists for that class and date.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the fitness test details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Fitness tests are waiting for the school database update.'},503);
  return academicReply({error:'Fitness test records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'tests';
  const test=params.get('testId');
  const campus=params.get('campus');
  const page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !['tests','sheet','summary'].includes(view) || (view==='sheet' && !uuid(test)) ||
    (test!==null && !uuid(test)) || (campus!==null && !text(campus,64)) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid fitness test view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='summary'?'director':'sports');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_fitness',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_test:test,p_campus:campus,p_page:page,p_today:academicToday(scope.state),
    });
    return error?fitnessError(error):academicReply(data);
  } catch (error) {return fitnessError(error)}
}

function fitnessValues(action:Action,body:Record<string,unknown>) {
  const {revision}=body;
  if (action!=='create' &&
    (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647))
    throw new Error('Reload this test before saving.');

  if (action==='save_results') {
    const entries=body.entries;
    if (!Array.isArray(entries) || !entries.length || entries.length>1000)
      throw new Error('Choose at least one student result to save.');
    const studentIds=new Set<string>();
    return {revision,entries:entries.map((entry:Partial<FitnessResult>|null)=>{
      const studentId=text(entry?.studentId,64);
      const {status,value}=entry??{};
      if (!studentId || studentIds.has(studentId) || typeof status!=='string' || !Object.hasOwn(fitnessStatuses,status) ||
        (status==='measured'?!validFitnessValue(value):value!==null))
        throw new Error('Check that each student has one valid result.');
      studentIds.add(studentId);
      return {studentId,status,value};
    })};
  }

  const {date,unit}=body;
  const name=text(body.name,80);
  if (!name || !validTaskDate(date) || typeof unit!=='string' || !Object.hasOwn(fitnessUnits,unit))
    throw new Error('Enter a test name, date, and measurement unit.');
  if (action==='edit') return {revision,name,date,unit};
  const classId=text(body.classId,64),campusId=text(body.campusId,64);
  if (!classId || !campusId) throw new Error('Choose the campus and class taking the test.');
  return {name,date,unit,classId,campusId};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,testId,action}=body??{};
  if (!uuid(workspaceId) || !uuid(testId) || (action!=='create' && action!=='edit' && action!=='save_results'))
    return academicReply({error:'Choose a valid fitness test action.'},400);
  try {
    const scope=await academicScope(workspaceId,'sports');
    if (scope.failure) return scope.failure;
    let values;
    try {values=fitnessValues(action,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the test details.'},400);}
    const {error}=await scope.admin.rpc('academyos_write_fitness',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_test:testId,p_values:values,p_today:academicToday(scope.state),
    });
    return error?fitnessError(error):academicReply({saved:true});
  } catch (error) {return fitnessError(error)}
}
