import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {performanceActions,performanceKinds,performanceStatuses,type PerformanceAction} from '@/features/arts/lib/arts-performances';
import {cleanArtsText} from '@/features/arts/lib/performing-arts';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const validKind=(value:unknown)=>typeof value==='string' && Object.hasOwn(performanceKinds,value);
const clockTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

function performanceError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This resource is already on the performance plan.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the performance details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The performance planner is waiting for the school database update.'},503);
  return academicReply({error:'The performance planner could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view') ?? 'upcoming';
  const id=params.get('performance');
  const kind=params.get('kind');
  const query=cleanArtsText(params.get('q') ?? '',100,0);
  const page=Number(params.get('page') ?? '0');
  if (!uuid(workspaceId) || !['upcoming','history','plan','choices'].includes(view) || query===undefined ||
      ((view==='plan'||view==='choices') && !uuid(id)) || (view==='choices'&&!validKind(kind)) ||
      !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid performance view.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_arts_performances_with_reservations',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_view:view,p_today:academicToday(scope.state),
      p_id:id,p_kind:kind,p_query:query,p_page:page,
    });
    return error?performanceError(error):academicReply(data);
  } catch (error) {
    return performanceError(error);
  }
}

function actionValues(action:PerformanceAction,body:Record<string,unknown>,today:string) {
  if (action==='add_link'||action==='remove_link') {
    const {performanceId,kind,targetId}=body;
    if (!uuid(performanceId) || (action==='add_link' && (!validKind(kind)||!uuid(targetId))))
      throw new Error('Choose a resource for this performance.');
    return {performanceId,kind,targetId};
  }
  const title=cleanArtsText(body.title,120);
  const venue=cleanArtsText(body.venue,100);
  const campusId=cleanArtsText(body.campusId,64);
  const {date,startsAt,endsAt,status,revision}=body;
  if (!title || !venue || !validTaskDate(date) || typeof startsAt!=='string' || !clockTime.test(startsAt) ||
      typeof endsAt!=='string' || !clockTime.test(endsAt) || startsAt>=endsAt ||
      (action==='create' && (!campusId || date<today)))
    throw new Error('Enter a title, venue, campus, date and an end time after the start time.');
  if (action==='edit' && (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647 ||
      typeof status!=='string' || !Object.hasOwn(performanceStatuses,status)))
    throw new Error('Reopen the performance and check its status.');
  return {title,venue,campusId,date,startsAt,endsAt,status,revision};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  if (!uuid(workspaceId) || !uuid(id) || !performanceActions.includes(action))
    return academicReply({error:'Choose a valid performance action.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    if (action==='reserve_asset'||action==='release_asset') {
      const {performanceId,reservationRevision}=body;
      if (!uuid(performanceId) || typeof reservationRevision!=='number' ||
          !Number.isInteger(reservationRevision) || reservationRevision<0 || reservationRevision>=2147483647)
        return academicReply({error:'Refresh this plan before changing its equipment reservation.'},400);
      const {error}=await scope.admin.rpc('academyos_set_arts_asset_reservation',{
        p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
        p_performance:performanceId,p_link:id,p_today:today,p_reservation_revision:reservationRevision,p_reserve:action==='reserve_asset',
      });
      return error?performanceError(error):academicReply({saved:true});
    }
    let values;
    try { values=actionValues(action,body,today); }
    catch (error) { return academicReply({error:error instanceof Error?error.message:'Check the performance details.'},400); }
    const {error}=await scope.admin.rpc('academyos_write_arts_performance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_today:today,p_values:values,
    });
    return error?performanceError(error):academicReply({saved:true});
  } catch (error) {
    return performanceError(error);
  }
}
