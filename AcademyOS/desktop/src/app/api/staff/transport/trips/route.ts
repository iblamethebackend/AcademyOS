import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

function tripError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a route at a campus assigned to you.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='23505') return academicReply({error:'This trip already exists. Reload the trip list.'},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Trip tracking is waiting for the school database update.'},503);
  return academicReply({error:'Transport trips could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),routeId=params.get('routeId'),tripId=params.get('tripId');
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||!uuid(routeId)||(tripId!==null&&!uuid(tripId))||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid trip view.'},400);
  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_transport_trips',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_route:routeId,p_trip:tripId,p_page:page,
    });
    return error?tripError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch(error) { return tripError(error) }
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,routeId,tripId,action,direction,riderId,marked,revision}=body??{};
  if(!uuid(workspaceId)||!uuid(routeId)||!uuid(tripId)||!['start','mark','complete'].includes(action))
    return academicReply({error:'Choose a valid trip action.'},400);
  if(action==='start'&&!['pickup','dropoff'].includes(direction))
    return academicReply({error:'Choose a pickup or drop-off run.'},400);
  if(action!=='start'&&(!Number.isInteger(revision)||revision<1||revision>=2147483647))
    return academicReply({error:'Reload the trip before saving.'},400);
  if(action==='mark'&&(!uuid(riderId)||typeof marked!=='boolean'))
    return academicReply({error:'Choose a student and a trip mark.'},400);

  const values=action==='start'?{direction}:action==='mark'?{revision,riderId,marked}:{revision};
  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_transport_trip',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_route:routeId,p_trip:tripId,p_action:action,p_values:values,p_today:academicToday(scope.state),
    });
    return error?tripError(error):academicReply({saved:true});
  } catch(error) { return tripError(error) }
}
