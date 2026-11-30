import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {uniformBookStoreOrderError} from '@/lib/supabase/uniform-book-store-orders';
import {isUniformBookStoreCampusId} from '@/lib/uniform-book-store';
import {workspaceIdPattern} from '@/lib/workspace-roles';
const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),page=params.get('page')??'0';
  if (!uuid(workspaceId) || !isUniformBookStoreCampusId(campus) || !/^\d{1,6}$/.test(page) || Number(page)>100000)
    return academicReply({error:'Choose a valid campus and alert page.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_store_stock_alerts',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_page:Number(page),
    });
    return error?uniformBookStoreOrderError(error):academicReply(data);
  } catch(error) {return uniformBookStoreOrderError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id}=body??{};
  if(!uuid(workspaceId) || !isUniformBookStoreCampusId(campusId) || !uuid(id))
    return academicReply({error:'Choose a valid stock alert.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_see_store_stock_alert',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_alert:id,
    });
    return error?uniformBookStoreOrderError(error):academicReply({saved:true});
  } catch(error) {return uniformBookStoreOrderError(error)}
}
