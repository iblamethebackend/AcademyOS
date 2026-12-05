import type {NextRequest} from 'next/server';
import {academicScope} from '@/server/tenancy/academic-scope';
import {uniformBookStoreOrderError} from '@/features/store/server/uniform-book-store-orders';
import {cleanUniformBookStoreLabel,isUniformBookStoreCampusId,maxStoreItemName} from '@/features/store/lib/uniform-book-store';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const rawQuery=(params.get('q')??'').trim();
  const query=rawQuery?cleanUniformBookStoreLabel(rawQuery,maxStoreItemName):'';
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || !isUniformBookStoreCampusId(campus) || query===null)
    return academicReply({error:'Choose a valid campus and catalogue search.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_find_uniform_book_store_order_items',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_query:query,
    });
    return error?uniformBookStoreOrderError(error):academicReply({items:data});
  } catch(error) {return uniformBookStoreOrderError(error)}
}
