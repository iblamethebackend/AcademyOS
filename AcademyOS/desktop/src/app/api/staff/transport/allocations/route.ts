import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const clean=(value:string)=>!/[\u0000-\u001f\u007f]/.test(value);

function allocationError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a route at a campus assigned to you.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='23505') return academicReply({error:'This allocation already exists. Reload the roster.'},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Student allocation is waiting for the school database update.'},503);
  return academicReply({error:'Transport allocations could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),routeId=params.get('routeId');
  const view=params.get('view')??'roster';
  const query=(params.get('q')??'').trim();
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||!uuid(routeId)||!['roster','students'].includes(view)||query.length>100||!clean(query)
    ||!Number.isInteger(page)||page<0||page>10000) return academicReply({error:'Choose a valid allocation view.'},400);

  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_transport_allocations',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_route:routeId,
      p_view:view,p_query:query,p_page:page,
    });
    return error?allocationError(error):academicReply(data);
  } catch(error) {return allocationError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,routeId,id,action,studentId,pickupId,dropoffId,revision}=body??{};
  if(!uuid(workspaceId)||!uuid(routeId)||!uuid(id)||!['assign','edit','remove'].includes(action))
    return academicReply({error:'Choose a valid allocation action.'},400);
  if(action==='assign'&&(typeof studentId!=='string'||studentId.length>64||!studentId.trim()||!clean(studentId)))
    return academicReply({error:'Choose an enrolled student.'},400);
  if(action!=='assign'&&(!Number.isInteger(revision)||revision<1||revision>=2147483647))
    return academicReply({error:'Reload the route roster before saving.'},400);
  if(action!=='remove'&&(!uuid(pickupId)||!uuid(dropoffId)))
    return academicReply({error:'Choose a pickup stop and a drop-off stop.'},400);
  const values=action==='assign'?{studentId,pickupId,dropoffId}:action==='edit'?{revision,pickupId,dropoffId}:{revision};
  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_transport_allocation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_route:routeId,p_id:id,p_action:action,p_values:values,
    });
    return error?allocationError(error):academicReply({saved:true});
  } catch(error) {return allocationError(error)}
}
