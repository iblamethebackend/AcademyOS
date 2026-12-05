import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {cleanUniformBookStoreLabel,isUniformBookStoreCampusId,maxStoreItemName,maxStoreSizeLabel,maxStoreSizes,maxStoreStock,
  type UniformBookStoreCategory,type UniformBookStoreSize} from '@/features/store/lib/uniform-book-store';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isUuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

const isStockCount=(value:unknown):value is number=>
  typeof value==='number' && Number.isInteger(value) && value>=0 && value<=maxStoreStock;

function parseSizes(value:unknown,category:UniformBookStoreCategory):UniformBookStoreSize[]|null {
  if (!Array.isArray(value)) return null;
  if (category==='book') return value.length===0?[]:null;
  if (!value.length || value.length>maxStoreSizes) return null;

  const sizes:UniformBookStoreSize[]=[];
  const labels=new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry!=='object' || Array.isArray(entry)) return null;
    const {quantity,minimum}=entry;
    const label=cleanUniformBookStoreLabel(entry.label,maxStoreSizeLabel);
    if (!label || labels.has(label.toLowerCase()) || !isStockCount(quantity) || !isStockCount(minimum)) return null;
    labels.add(label.toLowerCase());
    sizes.push({label,quantity,minimum});
  }
  return sizes;
}

function storeError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose an assigned store campus.'},403);
  if (code==='40001') return academicReply({error:message||'The item changed. Refresh the catalogue.'},409);
  if (code==='23505') return academicReply({error:'An item with that name is already in this category at the selected campus.'},409);
  if (code==='22023' || code==='23514' || code==='23502')
    return academicReply({error:'Check the catalogue item and stock counts.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The Uniform & Book Store will be available after the database update.'},503);
  return academicReply({error:'Store records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const category=params.get('category')??'all',page=params.get('page')??'0';
  if (!isUuid(workspaceId) || (campus!==null && !isUniformBookStoreCampusId(campus))
    || (category!=='all' && category!=='uniform' && category!=='book') || !/^\d{1,6}$/.test(page) || Number(page)>100000)
    return academicReply({error:'Choose a valid campus and catalogue category.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_uniform_book_store',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_category:category,p_page:Number(page),
    });
    return error?storeError(error):academicReply(data);
  } catch(error) {return storeError(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id,revision,category,archive=false}=body??{};
  if (!isUuid(workspaceId) || !isUniformBookStoreCampusId(campusId) || !isUuid(id)
    || !Number.isInteger(revision) || revision<0 || revision>=2147483647
    || typeof archive!=='boolean' || (archive && revision===0))
    return academicReply({error:'Choose a valid item and campus.'},400);

  const name=archive?null:cleanUniformBookStoreLabel(body.name,maxStoreItemName);
  const sizes=!archive && (category==='book' || category==='uniform')?parseSizes(body.sizes,category):null;
  if (!archive && (!name || !sizes || (body.quantity!==undefined &&
    (category!=='book' || !isStockCount(body.quantity))) || (body.minimum!==undefined &&
    (category!=='book' || !isStockCount(body.minimum)))))
    return academicReply({error:'Enter an item name. For uniforms, add distinct sizes with whole-number stock counts and reorder points.'},400);
  try {
    const scope=await academicScope(workspaceId,'uniform_book_store');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_uniform_book_store_item',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,p_category:archive?null:category,
      p_name:name,p_sizes:sizes,p_archive:archive,
      p_quantity:!archive && category==='book'?(body.quantity??null):null,
      p_minimum:!archive && category==='book'?(body.minimum??null):null,
    });
    return error?storeError(error):academicReply({saved:true});
  } catch(error) {return storeError(error)}
}
