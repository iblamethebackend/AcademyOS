import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {cleanCanteenLabel,isCanteenCampusId} from '@/features/canteen/lib/canteen';
import {canteenOrderStatuses,maxCanteenOrderLines,maxCanteenOrderQuantity,
  type CanteenOrderItem} from '@/features/canteen/lib/canteen-orders';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isUuid = (value: unknown): value is string => typeof value==='string' && workspaceIdPattern.test(value);

function parseItems(value: unknown): CanteenOrderItem[] | null {
  if (!Array.isArray(value) || value.length<1 || value.length>maxCanteenOrderLines) return null;
  const items: CanteenOrderItem[]=[];
  for (const entry of value) {
    if (!entry || typeof entry!=='object' || Array.isArray(entry)) return null;
    const name=cleanCanteenLabel(entry.name,100);
    const quantity=entry.quantity;
    if (!name || typeof quantity!=='number' || !Number.isInteger(quantity) ||
      quantity<1 || quantity>maxCanteenOrderQuantity) return null;
    items.push({name,quantity});
  }
  return items;
}

function orderError(error: unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Canteen access is required.'},403);
  if (code==='40001') return academicReply({error:message||'This order changed. Refresh the list.'},409);
  if (code==='22023' || code==='23514' || code==='23502') return academicReply({error:'Check the order details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Canteen orders will be available after the database update.'},503);
  return academicReply({error:'Canteen orders could not be reached. Try again shortly.'},503);
}

export async function GET(request: NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const view=params.get('view')??'open',page=params.get('page')??'0';
  if (!isUuid(workspaceId) || !isCanteenCampusId(campus) || (view!=='open' && view!=='closed')
    || !/^\d{1,6}$/.test(page) || Number(page)>100000)
    return academicReply({error:'Choose a valid campus, order view and page.'},400);
  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_canteen_orders',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_page:Number(page),
    });
    return error?orderError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {return orderError(error)}
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id,studentId=null,reviewId=null}=body??{};
  const reference=cleanCanteenLabel(body?.reference,100),items=parseItems(body?.items);
  if (!isUuid(workspaceId) || !isCanteenCampusId(campusId) || !isUuid(id) || !reference || !items
    || (studentId!==null && (typeof studentId!=='string' || studentId!==cleanCanteenLabel(studentId,64))) || (reviewId!==null && !isUuid(reviewId)))
    return academicReply({error:'Enter an order reference and item names with whole-number quantities.'},400);
  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const orderArgs={
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_reference:reference,p_items:items,
    };
    if (studentId!==null) {
      const {data,error}=await scope.admin.rpc('academyos_record_student_canteen_order',{
        ...orderArgs,p_student:studentId,p_today:academicToday(scope.state),p_prior_review:reviewId,
      });
      return error?orderError(error):academicReply(data);
    }
    const {error}=await scope.admin.rpc('academyos_create_canteen_order',orderArgs);
    return error?orderError(error):academicReply({saved:true});
  } catch (error) {return orderError(error)}
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id,revision,status,reviewId=null}=body??{};
  if (!isUuid(workspaceId) || !isCanteenCampusId(campusId) || !isUuid(id)
    || !Number.isInteger(revision) || revision<1 || revision>=2147483647
    || typeof status!=='string' || !Object.hasOwn(canteenOrderStatuses,status) || (reviewId!==null && !isUuid(reviewId)))
    return academicReply({error:'Choose a valid order and status.'},400);
  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_set_canteen_order_status',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,p_status:status,p_prior_review:reviewId,
    });
    return error?orderError(error):academicReply(data);
  } catch (error) {return orderError(error)}
}
