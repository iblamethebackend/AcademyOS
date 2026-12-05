import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {housePointLimit,housePointViews,type HousePointAction} from '@/features/school-setup/lib/house-points';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const actions = ['create_house','rename_house','archive_house','restore_house','record','reverse'] as const;
function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function text(value:unknown,max:number) {
  if (typeof value!=='string') return undefined;
  const trimmed=value.trim();
  return trimmed.length && trimmed.length<=max && !/[\u0000-\u001f\u007f]/.test(trimmed)?trimmed:undefined;
}

function houseError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This house name or entry is already in use.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the house points details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'House points are waiting for the school database update.'},503);
  return academicReply({error:'House points could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'ledger';
  const campus=params.get('campus');
  const period=params.get('period')??'year';
  const page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !housePointViews.some(option=>option===view) || (campus!==null && !text(campus,64)) ||
      (period!=='year' && period!=='all') || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid house points view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='setup'?'owner':view==='standings'?'director':'sports');
    if (scope.failure) return scope.failure;
    const {name,start,end}=scope.state.academic;
    const academicYear=validTaskDate(start) && validTaskDate(end) && start<=end?{name,start,end}:null;
    const currentPeriod=view!=='setup' && period==='year'?academicYear:null;
    const {data,error}=await scope.admin.rpc('academyos_read_house_points',{
      // Only the campus-scoped ledger is per member; setup (owner) and standings (director) are whole-school views.
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:view==='ledger'?scope.memberId??null:null,
      p_view:view,p_campus:campus,p_from:currentPeriod?.start??null,p_through:currentPeriod?.end??null,p_page:page,
    });
    return error?houseError(error):academicReply({...data,academicYear,today:academicToday(scope.state)});
  } catch (error) {return houseError(error)}
}

function valuesFor(action:HousePointAction,body:Record<string,unknown>) {
  if (action==='record' || action==='reverse') {
    const reason=text(body.reason,160);
    if (!reason) throw new Error('Enter a reason for the point entry.');
    if (action==='reverse') {
      if (!uuid(body.entryId)) throw new Error('Choose a point entry to reverse.');
      return {entryId:body.entryId,reason};
    }
    const {houseId,points,date}=body;
    if (!uuid(houseId) || typeof points!=='number' || !Number.isInteger(points) ||
        !points || Math.abs(points)>housePointLimit || !validTaskDate(date))
      throw new Error('Choose a house, a date and a nonzero whole number of points.');
    return {houseId,points,date,reason};
  }
  const name=text(body.name,60);
  if ((action==='create_house' || action==='rename_house') && !name) throw new Error('Enter a house name.');
  if (action==='create_house') {
    const campusId=text(body.campusId,64);
    if (!campusId) throw new Error('Choose a campus.');
    return {campusId,name};
  }
  const {revision}=body;
  if (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647)
    throw new Error('Reload the house before saving.');
  return {name,revision};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  const selected=actions.find(option=>option===action);
  if (!uuid(workspaceId) || !uuid(id) || !selected) return academicReply({error:'Choose a valid house points action.'},400);
  try {
    const scope=await academicScope(workspaceId,selected==='record'||selected==='reverse'?'sports':'owner');
    if (scope.failure) return scope.failure;
    let values;
    try {values=valuesFor(selected,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the house points details.'},400);}
    const {error}=await scope.admin.rpc('academyos_write_house_points',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId??null,
      p_action:selected,p_id:id,p_values:values,p_today:academicToday(scope.state),
    });
    return error?houseError(error):academicReply({saved:true});
  } catch (error) {return houseError(error)}
}
