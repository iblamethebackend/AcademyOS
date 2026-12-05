import type {NextRequest} from 'next/server';
import {academicToday,schoolWeek} from '@/features/academics/lib/academic-timetable';
import {cleanArtsText,rehearsalActions,type RehearsalAction} from '@/features/arts/lib/performing-arts';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function rehearsalError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'A rehearsal room with that name already exists at this campus.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the rehearsal details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Rehearsals are waiting for the school database update.'},503);
  return academicReply({error:'The rehearsal schedule could not be reached. Try again shortly.'},503);
}

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const date=params.get('date');
  const campus=params.get('campus');
  const page=Number(params.get('page') ?? '0');
  if (!uuid(workspaceId) || (date!==null && !validTaskDate(date)) ||
      (campus!==null && !cleanArtsText(campus,64)) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid campus and rehearsal week.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    const {from,through}=schoolWeek(date ?? today);
    const {data,error}=await scope.admin.rpc('academyos_read_rehearsals_with_ensembles',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_from:from,p_through:through,p_campus:campus,p_page:page,
    });
    return error?rehearsalError(error):academicReply({...data,today,from,through});
  } catch (error) {
    return rehearsalError(error);
  }
}

const clockTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

function rehearsalValues(action:RehearsalAction,body:Record<string,unknown>,today:string) {
  if (action==='add_room') {
    const name=cleanArtsText(body.name,80)?.replace(/\s+/g,' ');
    const campusId=cleanArtsText(body.campusId,64);
    if (!name || !campusId) throw new Error('Enter a room name and choose a campus.');
    return {name,campusId};
  }
  const {revision}=body;
  if (action!=='schedule' && (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647))
    throw new Error('Reopen the rehearsal before making a change.');
  if (action==='cancel') return {revision};
  const title=cleanArtsText(body.title,120);
  const group=cleanArtsText(body.group ?? '',80,0);
  const {roomId,date,startsAt,endsAt}=body;
  const ensembleId=body.ensembleId===''?null:body.ensembleId;
  if (ensembleId!==undefined && ensembleId!==null && !uuid(ensembleId)) throw new Error('Choose a valid ensemble.');
  if (!title || group===undefined || !uuid(roomId) || !validTaskDate(date) || date<today ||
      typeof startsAt!=='string' || !clockTime.test(startsAt) || typeof endsAt!=='string' || !clockTime.test(endsAt) || startsAt>=endsAt)
    throw new Error('Enter a rehearsal title, room, upcoming date, and an end time after the start time.');
  return {title,group,roomId,date,startsAt,endsAt,revision,ensembleId};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  if (!uuid(workspaceId) || !uuid(id) || !rehearsalActions.includes(action))
    return academicReply({error:'Choose a valid rehearsal action.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    let values;
    try { values=rehearsalValues(action,body,today); }
    catch (error) { return academicReply({error:error instanceof Error?error.message:'Check the rehearsal details.'},400); }
    const {error}=await scope.admin.rpc('academyos_write_rehearsal_with_ensemble',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_today:today,p_values:values,
    });
    return error?rehearsalError(error):academicReply({saved:true});
  } catch (error) {
    return rehearsalError(error);
  }
}
