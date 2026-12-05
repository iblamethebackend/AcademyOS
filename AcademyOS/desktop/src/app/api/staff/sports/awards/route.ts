import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {awardKinds} from '@/features/sports/lib/sports-awards';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

type Action = 'create'|'edit'|'void';

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function text(value:unknown,max:number,min=1) {
  if (typeof value!=='string') return undefined;
  const trimmed=value.trim();
  return trimmed.length>=min && trimmed.length<=max && !/[\u0000-\u001f\u007f]/.test(trimmed)?trimmed:undefined;
}

function awardError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This recipient already has this award for the event and date.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the award details and recipient.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Sports awards are waiting for the school database update.'},503);
  return academicReply({error:'Sports awards could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'awards';
  const campus=params.get('campus');
  const team=params.get('team');
  const kind=params.get('kind');
  const query=text(params.get('q')??'',100,0);
  const page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !['awards','summary','students','teams','fixtures'].includes(view) ||
    (campus!==null && !text(campus,64)) || (kind!==null && !Object.hasOwn(awardKinds,kind)) ||
    (team!==null && !uuid(team)) || (view==='fixtures' && !team) ||
    (['students','teams','fixtures'].includes(view) && !campus) ||
    query===undefined || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid sports awards view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='summary'?'director':'sports');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_sports_awards',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_campus:campus,p_team:team,p_query:query,p_kind:kind,p_page:page,p_today:academicToday(scope.state),
    });
    return error?awardError(error):academicReply(data);
  } catch (error) {return awardError(error)}
}

function awardValues(action:Action,body:Record<string,unknown>) {
  const {revision}=body;
  if (action!=='create' &&
    (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647))
    throw new Error('Reload the award register before saving.');
  if (action==='void') return {revision};
  const {kind,date}=body;
  const title=text(body.title,100),event=text(body.event,100),sport=text(body.sport,60);
  if (!title || !event || !sport || typeof kind!=='string' || !Object.hasOwn(awardKinds,kind) || !validTaskDate(date))
    throw new Error('Enter the title, event, sport, award type and date.');
  const details={title,event,sport,kind,date,revision};
  if (action==='edit') return details;
  const {recipientKind,fixtureId}=body;
  const campusId=text(body.campusId,64),recipientId=text(body.recipientId,64);
  if (!campusId || !recipientId || (recipientKind!=='student' && recipientKind!=='team') ||
    (recipientKind==='team' && !uuid(recipientId)))
    throw new Error('Choose a campus and a valid student or team.');
  const fixture=fixtureId==='' || fixtureId===undefined || fixtureId===null?null:fixtureId;
  if (fixture!==null && (recipientKind!=='team' || !uuid(fixture)))
    throw new Error('Choose a completed fixture for the selected team.');
  return {...details,campusId,recipientKind,recipientId,fixtureId:fixture};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,awardId,action}=body??{};
  if (!uuid(workspaceId) || !uuid(awardId) || (action!=='create' && action!=='edit' && action!=='void'))
    return academicReply({error:'Choose a valid sports award action.'},400);
  try {
    const scope=await academicScope(workspaceId,'sports');
    if (scope.failure) return scope.failure;
    let values;
    try {values=awardValues(action,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the award details.'},400);}
    const {error}=await scope.admin.rpc('academyos_write_sports_award',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_award:awardId,p_values:values,p_today:academicToday(scope.state),
    });
    return error?awardError(error):academicReply({saved:true});
  } catch (error) {return awardError(error)}
}
