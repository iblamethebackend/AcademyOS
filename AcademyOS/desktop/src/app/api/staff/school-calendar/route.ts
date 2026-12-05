import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {parseCalendarEvent,validCalendarMonth} from '@/features/academics/lib/school-calendar';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {calendarContext,schoolCalendarError,schoolCalendarReply} from '@/features/academics/server/school-calendar';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),month=params.get('month'),view=params.get('view')??'staff';
  if (!isId(workspaceId) || (view!=='staff'&&view!=='director') || (month!==null&&!validCalendarMonth(month)))
    return academicReply({error:'Choose a valid school and calendar month.'},400);
  try {
    const scope=await academicScope(workspaceId,view);
    if (scope.failure) return scope.failure;
    const context=calendarContext(scope.state,month);
    const {data,error}=await scope.admin.rpc('academyos_read_staff_school_calendar',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_manage:view==='director',p_month:context.month+'-01',
    });
    return error?schoolCalendarError(error):schoolCalendarReply(data,context);
  } catch (error) {
    return schoolCalendarError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {workspaceId,id,action,expectedRevision}=payload??{};
  if (!isId(workspaceId)||!isId(id)||(action!=='save'&&action!=='cancel')||
      !Number.isInteger(expectedRevision)||expectedRevision<0||expectedRevision>2147483646||
      (action==='cancel'&&expectedRevision===0))
    return academicReply({error:'Choose a valid event to save or cancel.'},400);
  const event=action==='save'?parseCalendarEvent(payload.event):null;
  if (action==='save'&&!event)
    return academicReply({error:'Check the event details. Timed events need an end time after the start.'},400);
  try {
    const scope=await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_school_calendar_event',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_action:action,p_expected:expectedRevision,p_event:event,
    });
    return error?schoolCalendarError(error):academicReply({saved:true});
  } catch (error) {
    return schoolCalendarError(error);
  }
}
