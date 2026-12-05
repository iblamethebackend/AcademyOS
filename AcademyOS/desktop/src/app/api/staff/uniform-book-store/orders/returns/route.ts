import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {uniformBookStoreOrderError} from '@/features/store/server/uniform-book-store-orders';
import {isUniformBookStoreCampusId} from '@/features/store/lib/uniform-book-store';
import {parseUniformBookStoreOrderLines} from '@/features/store/lib/uniform-book-store-order-input';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isUuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,orderId,id,revision}=body??{};
  const items=parseUniformBookStoreOrderLines(body?.items);
  if (!isUuid(workspaceId) || !isUniformBookStoreCampusId(campusId) || !isUuid(orderId) || !isUuid(id)
    || !Number.isInteger(revision) || revision<1 || revision>=2147483647 || !items)
    return academicReply({error:'Choose an order and whole-number return quantities.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_return_uniform_book_store_order',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_order:orderId,p_expected:revision,p_id:id,p_items:items,
    });
    return error?uniformBookStoreOrderError(error):academicReply({saved:true});
  } catch(error) {return uniformBookStoreOrderError(error)}
}
