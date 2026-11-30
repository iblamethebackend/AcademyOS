import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/lib/academic-timetable';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {uniformBookStoreOrderError} from '@/lib/supabase/uniform-book-store-orders';
import {cleanUniformBookStoreLabel,isUniformBookStoreCampusId,maxStoreSizeLabel} from '@/lib/uniform-book-store';
import {maxStoreOrderItems,maxStoreOrderQuantity,maxStoreOrderReference,type UniformBookStoreOrderInput} from '@/lib/uniform-book-store-orders';
import {workspaceIdPattern} from '@/lib/workspace-roles';

const isUuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

function parseLines(value:unknown):UniformBookStoreOrderInput[]|null {
  if (!Array.isArray(value) || !value.length || value.length>maxStoreOrderItems) return null;
  const lines:UniformBookStoreOrderInput[]=[];
  const distinctLines=new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry!=='object' || Array.isArray(entry)) return null;
    const {itemId,quantity}=entry;
    const size=entry.size===null?null:cleanUniformBookStoreLabel(entry.size,maxStoreSizeLabel);
    if (!isUuid(itemId) || (entry.size!==null && !size) || typeof quantity!=='number'
      || !Number.isInteger(quantity) || quantity<1 || quantity>maxStoreOrderQuantity) return null;
    const canonicalId=itemId.toLowerCase();
    const key=canonicalId+':'+(size?.toLowerCase()??'');
    if (distinctLines.has(key)) return null;
    distinctLines.add(key);
    lines.push({itemId:canonicalId,size,quantity});
  }
  return lines;
}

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
  const items=parseLines(body?.items);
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
