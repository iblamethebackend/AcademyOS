import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {bookingActivities,roomActivities,roomKinds,sportsActions,sportsBookingActions,sportsViews,venueKinds,type SportsAction,type SportsBookingAction} from '@/features/sports/lib/sports-pe';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function field(value:unknown,max:number,min=1) {
  if (typeof value!=='string') return undefined;
  const clean=value.trim();
  return clean.length>=min && clean.length<=max && !/[\u0000-\u001f\u007f]/.test(clean)?clean:undefined;
}

function isAction(value:unknown):value is SportsAction {
  return sportsActions.some(action=>action===value);
}

function isBookingAction(value:unknown):value is SportsBookingAction {
  return sportsBookingActions.some(action=>action===value);
}

function sportsError(error:unknown,booking=false) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'This booking is managed by another department.'},403);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:booking?'This venue name or booking is already in use.':'The team name or roster entry is already in use. Reload and check the existing records.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the Sports & PE details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Sports & PE is waiting for the school database update.'},503);
  return academicReply({error:'Sports & PE records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const campus=params.get('campus');
  const view=params.get('view') ?? 'teams';
  const teamId=params.get('teamId');
  const date=params.get('date');
  const facilities=view==='facilities_bookings' || view==='director_rooms';
  const bookingView=facilities || view==='bookings' || view==='director_bookings';
  const directorView=view==='summary' || view==='director_bookings' || view==='director_rooms';
  const query=field(params.get('q') ?? '',100,0);
  const page=Number(params.get('page') ?? '0');
  if (!uuid(workspaceId) || !sportsViews.some(option=>option===view) || query===undefined ||
      (date!==null && !validTaskDate(date)) || (campus!==null && !field(campus,64)) || (teamId!==null && !uuid(teamId)) ||
      ((view==='roster' || view==='students') && !teamId) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid Sports & PE view.'},400);
  try {
    const scope=await academicScope(workspaceId,directorView?'director':facilities?'facilities':'sports');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    if (bookingView) {
      const {data,error}=await scope.admin.rpc('academyos_read_sports_bookings',{
        p_workspace:workspaceId,p_revision:scope.revision,p_member:directorView?null:scope.memberId,
        p_campus:campus,p_date:date??today,p_page:page,...(facilities?{p_department:'facilities'}:{}),
      });
      return error?sportsError(error,true):academicReply(data);
    }
    const {data,error}=await scope.admin.rpc('academyos_read_sports',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_campus:campus,p_team:teamId,p_query:query,p_page:page,p_today:today,
    });
    return error?sportsError(error):academicReply(data);
  } catch (error) {
    return sportsError(error);
  }
}

const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

function required(value:unknown,max:number,label:string) {
  const clean=field(value,max);
  if (!clean) throw new Error('Enter '+label+'.');
  return clean;
}

function revisionOf(value:unknown) {
  if (typeof value!=='number' || !Number.isInteger(value) || value<1 || value>=2147483647)
    throw new Error('Reload Sports & PE before editing this record.');
  return value;
}

function sportsSlot(body:Record<string,unknown>) {
  const {date,startsAt,endsAt}=body;
  if (!validTaskDate(date) || typeof startsAt!=='string' || typeof endsAt!=='string' ||
      !timePattern.test(startsAt) || !timePattern.test(endsAt) || startsAt>=endsAt)
    throw new Error('Choose a date and an end time after the start time.');
  return {date,startsAt,endsAt};
}

function bookingValues(action:SportsBookingAction,body:Record<string,unknown>,facilities:boolean) {
  if (action==='register_venue') {
    const kind=body.kind;
    if (typeof kind!=='string' || !Object.hasOwn(facilities?roomKinds:venueKinds,kind)) throw new Error('Choose a venue type.');
    return {campusId:required(body.campusId,64,'a campus'),name:required(body.name,100,'a venue name'),kind};
  }
  if (action==='cancel_booking') return {revision:revisionOf(body.revision)};
  const {venueId,activity}=body;
  if (!uuid(venueId)) throw new Error('Choose a venue.');
  if (typeof activity!=='string' || !Object.hasOwn(facilities?roomActivities:bookingActivities,activity)) throw new Error('Choose a booking activity.');
  return {venueId,activity,title:required(body.title,100,'a booking title'),...sportsSlot(body),
    ...(action==='edit_booking'?{revision:revisionOf(body.revision)}:{})};
}

function sportsValues(action:SportsAction,body:Record<string,unknown>) {
  if (action==='add_member' || action==='remove_member' || action==='schedule_fixture') {
    if (!uuid(body.teamId)) throw new Error('Choose a team.');
  }
  const revision=body.revision;
  if (action==='edit_team' || action==='edit_fixture' || action==='cancel_fixture' || action==='record_result') {
    revisionOf(revision);
  }
  switch (action) {
    case 'create_team':
    case 'edit_team':
      return {
        name:required(body.name,80,'a team name'),sport:required(body.sport,60,'a sport'),
        ...(action==='create_team'?{campusId:required(body.campusId,64,'a campus')}:{revision}),
      };
    case 'add_member':
      return {teamId:body.teamId,studentId:required(body.studentId,64,'an enrolled student')};
    case 'remove_member':
      return {teamId:body.teamId};
    case 'schedule_fixture':
    case 'edit_fixture': {
      return {teamId:body.teamId,revision,...sportsSlot(body),
        opponent:required(body.opponent,100,'an opponent'),venue:required(body.venue,100,'a venue')};
    }
    case 'record_result':
      return {result:required(body.result,160,'a result'),revision};
    case 'cancel_fixture':
      return {revision};
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  const booking=isBookingAction(action);
  const facilities=booking && body?.department==='facilities';
  if (!uuid(workspaceId) || !uuid(id) || (!booking && !isAction(action)))
    return academicReply({error:'Choose a valid Sports & PE action.'},400);
  try {
    const scope=await academicScope(workspaceId,facilities?'facilities':'sports');
    if (scope.failure) return scope.failure;
    let values;
    try {values=booking?bookingValues(action,body,facilities):sportsValues(action,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the Sports & PE details.'},400);}
    const parameters={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_values:values};
    const {error}=booking?await scope.admin.rpc('academyos_write_sports_booking',{...parameters,...(facilities?{p_department:'facilities'}:{})})
      :await scope.admin.rpc('academyos_write_sports',{...parameters,p_today:academicToday(scope.state)});
    return error?sportsError(error,booking):academicReply({saved:true});
  } catch (error) {
    return sportsError(error);
  }
}
