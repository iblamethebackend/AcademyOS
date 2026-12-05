import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {uniformBookStoreOrderError} from '@/features/store/server/uniform-book-store-orders';
import {cleanUniformBookStoreLabel,isUniformBookStoreCampusId} from '@/features/store/lib/uniform-book-store';
import {maxStoreOrderReference} from '@/features/store/lib/uniform-book-store-orders';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

import {parseUniformBookStoreOrderLines} from '@/features/store/lib/uniform-book-store-order-input';

const isUuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);


export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const view=params.get('view')??'pending',page=params.get('page')??'0';
  if (!isUuid(workspaceId) || !isUniformBookStoreCampusId(campus) || (view!=='pending' && view!=='fulfilled')
    || !/^\d{1,6}$/.test(page) || Number(page)>100000)
    return academicReply({error:'Choose a valid campus, order view and page.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_uniform_book_store_orders',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_page:Number(page),
    });
    return error?uniformBookStoreOrderError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch(error) {return uniformBookStoreOrderError(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id}=body??{};
  const reference=cleanUniformBookStoreLabel(body?.reference,maxStoreOrderReference);
  const items=parseUniformBookStoreOrderLines(body?.items);
  if (!isUuid(workspaceId) || !isUniformBookStoreCampusId(campusId) || !isUuid(id) || !reference || !items)
    return academicReply({error:'Enter an order reference and distinct catalogue items with valid sizes and quantities.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_create_uniform_book_store_order',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_reference:reference,p_items:items,
    });
    return error?uniformBookStoreOrderError(error):academicReply({saved:true});
  } catch(error) {return uniformBookStoreOrderError(error)}
}

export async function PATCH(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campusId,id,revision}=await request.json().catch(()=>null)??{};
  if (!isUuid(workspaceId) || !isUniformBookStoreCampusId(campusId) || !isUuid(id)
    || !Number.isInteger(revision) || revision<1 || revision>=2147483647)
    return academicReply({error:'Choose a valid order to fulfill.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_fulfill_uniform_book_store_order',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,
    });
    return error?uniformBookStoreOrderError(error):academicReply({saved:true});
  } catch(error) {return uniformBookStoreOrderError(error)}
}
