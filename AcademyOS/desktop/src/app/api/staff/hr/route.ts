import type {NextRequest} from 'next/server';
import {leaveKinds} from '@/features/hr/lib/hr';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const viewRoles={register:'hr',hr_history:'hr',mine:'staff',principal:'principal',director:'director'} as const;
const leaveActions=['profile','balance','request','withdraw','approve','decline'] as const;
type LeaveAction=typeof leaveActions[number];
function clean(value:unknown,max:number,min=0) {
  if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value)||value.trim().length<min||value.trim().length>max)
    throw new Error('Check the fields and their lengths before saving.');
  return value.trim();
}
function date(value:unknown) {
  if(!validTaskDate(value)||value.startsWith('0000')) throw new Error('Choose a valid date.');
  return value;
}
function revision(value:unknown) {
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>=2147483647)
    throw new Error('Reload this record before saving.');
  return value;
}
function kind(value:unknown) {
  if(typeof value!=='string'||!Object.hasOwn(leaveKinds,value)) throw new Error('Choose a leave type.');
  return value;
}
function hrError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'This HR record is outside your access.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(code==='23505') return academicReply({error:'This request already exists. Reload before continuing.'},409);
  if(familyStorageMissing(error)) return academicReply({error:'HR is waiting for the school database update.'},503);
  return academicReply({error:'HR records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'mine';
  const filter=params.get('filter')??'all';
  const query=(params.get('q')??'').trim();
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||!Object.hasOwn(viewRoles,view)||!['all','pending'].includes(filter)||
    query.length>100||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid HR view.'},400);
  try {
    const scope=await academicScope(workspaceId,viewRoles[view as keyof typeof viewRoles]);
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_view:view,p_query:query,p_filter:filter,p_page:page,
    });
    return error?hrError(error):academicReply(data);
  } catch(error) {return hrError(error)}
}

function writeValues(action:LeaveAction,body:Record<string,unknown>) {
  if(action==='profile') return {memberId:clean(body.memberId,64,1),revision:revision(body.revision),
    designation:clean(body.designation,100),workPhone:clean(body.workPhone,32),joinedOn:body.joinedOn===''?null:date(body.joinedOn)};
  if(action==='balance') {
    const entitled=body.entitled;
    if(typeof entitled!=='number'||!Number.isInteger(entitled)||entitled<0||entitled>366)
      throw new Error('Enter a whole-day entitlement from 0 to 366.');
    return {memberId:clean(body.memberId,64,1),revision:revision(body.revision),
      periodStart:date(body.periodStart),kind:kind(body.kind),entitled};
  }
  if(action==='request') {
    const startsOn=date(body.startsOn),endsOn=date(body.endsOn);
    if(endsOn<startsOn) throw new Error('The last day must be on or after the first day.');
    return {campus:clean(body.campus,64,1),startsOn,endsOn,kind:kind(body.kind),reason:clean(body.reason,500,1)};
  }
  return {revision:revision(body.revision),note:action==='withdraw'?'':clean(body.note??'',300,action==='decline'?1:0)};
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action,reviewer}=body??{};
  if(!uuid(workspaceId)||!leaveActions.includes(action)||(!['profile','balance'].includes(action)&&!uuid(id))
    ||(['approve','decline'].includes(action)&&reviewer!=='principal'&&reviewer!=='director'))
    return academicReply({error:'Choose a valid HR action.'},400);
  const role=action==='profile'||action==='balance'?'hr':action==='approve'||action==='decline'?reviewer as 'principal'|'director':'staff';
  try {
    const scope=await academicScope(workspaceId,role);
    if(scope.failure) return scope.failure;
    let values;
    try {values=writeValues(action,body)}
    catch(error) {return academicReply({error:error instanceof Error?error.message:'Check the HR record and try again.'},400)}
    const {error}=await scope.admin.rpc('academyos_write_hr',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:role,p_action:action,p_id:id??null,p_values:values,
    });
    return error?hrError(error):academicReply({saved:true});
  } catch(error) {return hrError(error)}
}
