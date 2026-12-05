import type {NextRequest} from 'next/server';
import {cleanCanteenLabel,isCanteenCampusId} from '@/features/canteen/lib/canteen';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campusId,query}=await request.json().catch(()=>null)??{};
  const term=cleanCanteenLabel(query,100);
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId)
    || !isCanteenCampusId(campusId) || !term || term.length<2)
    return academicReply({error:'Enter at least two characters to find a student.'},400);
  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_find_canteen_order_students',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_query:term,
    });
    if (error?.code==='42501') return academicReply({error:'Choose a campus assigned to you.'},403);
    if (error?.code==='40001') return academicReply({error:'School assignments changed. Refresh Canteen and try again.'},409);
    if (!error) return academicReply({students:data});
  } catch {
    // Do not include student search terms or database details in the response.
  }
  return academicReply({error:'Student search could not be completed. Try again shortly.'},503);
}
