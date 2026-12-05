import type {NextRequest} from 'next/server';
import {recruitmentActions,recruitmentStages,type RecruitmentAction} from '@/features/hr/lib/hr-recruitment';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const views=['vacancies','candidates','offers'];

function clean(value:unknown,max:number,min=1) {
  if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value)||value.trim().length<min||value.trim().length>max)
    throw new Error('Check the required fields before saving.');
  return value.trim();
}

function recruitmentError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'This recruitment record is outside your access.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(code==='23505') return academicReply({error:'This record already exists. Check the vacancy or the candidate email.'},409);
  if(familyStorageMissing(error)) return academicReply({error:'Recruitment is waiting for the school database update.'},503);
  return academicReply({error:'Recruitment records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'vacancies';
  const vacancy=params.get('vacancyId');
  const stage=params.get('stage');
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||!views.includes(view)||(view==='candidates'?!uuid(vacancy):vacancy!==null)
    ||(stage!==null&&(view!=='candidates'||!Object.hasOwn(recruitmentStages,stage)))
    ||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid recruitment view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='offers'?'director':'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_recruitment',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_view:view,p_vacancy:vacancy,p_stage:stage,p_page:page,
    });
    return error?recruitmentError(error):academicReply(data);
  } catch(error) {return recruitmentError(error)}
}

function valuesFor(action:RecruitmentAction,body:Record<string,unknown>) {
  if(action==='save_vacancy') {
    const {positions,open,revision}=body;
    if(typeof positions!=='number'||!Number.isInteger(positions)||positions<1||positions>100||typeof open!=='boolean')
      throw new Error('Enter the number of positions from 1 to 100.');
    return {title:clean(body.title,100),positions,open,campus:revision===0?clean(body.campus,64):null};
  }
  if(action==='save_candidate') {
    const name=clean(body.name,100),email=clean(body.email,254).toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid candidate email.');
    return {name,email};
  }
  if(action==='interview') {
    const date=body.interviewOn;
    if(!validTaskDate(date)||date.startsWith('0000')) throw new Error('Choose an interview date.');
    return {interviewOn:date};
  }
  if(action==='return_offer'||action==='approve_offer')
    return {note:clean(body.note??'',300,action==='return_offer'?1:0)};
  return {};
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,vacancyId,revision,action}=body??{};
  if(!uuid(workspaceId)||!uuid(id)||typeof action!=='string'||!Object.hasOwn(recruitmentActions,action)
    ||(action!=='save_vacancy'&&!uuid(vacancyId))||!Number.isInteger(revision)||revision<0||revision>=2147483647)
    return academicReply({error:'Choose a valid recruitment action.'},400);
  const audience=action==='approve_offer'||action==='return_offer'?'director':'hr';
  try {
    const scope=await academicScope(workspaceId,audience);
    if(scope.failure) return scope.failure;
    let values;
    try {values=valuesFor(action as RecruitmentAction,body)}
    catch(error) {return academicReply({error:error instanceof Error?error.message:'Check this recruitment record.'},400)}
    const {error}=await scope.admin.rpc('academyos_write_hr_recruitment',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_audience:audience,p_action:action,p_id:id,p_vacancy:action==='save_vacancy'?null:vacancyId,
      p_expected:revision,p_values:values,
    });
    return error?recruitmentError(error):academicReply({saved:true});
  } catch(error) {return recruitmentError(error)}
}
