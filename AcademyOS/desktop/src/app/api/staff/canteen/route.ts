import type {NextRequest} from 'next/server';
import {academicToday} from '@/lib/academic-timetable';
import {canteenAllergens,canteenMeals} from '@/lib/canteen';
import {isSameOrigin} from '@/lib/request-origin';
import {validTaskDate} from '@/lib/staff-tasks';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

const isUuid = (value: unknown): value is string => typeof value==='string' && workspaceIdPattern.test(value);
const isDate = (value: unknown): value is string => validTaskDate(value) && !value.startsWith('0000-');
const isCampus = (value: unknown): value is string =>
  typeof value==='string' && value===cleanLabel(value,64);
const isQuantity = (value: unknown): value is number =>
  typeof value==='number' && value>=0 && value<1_000_000_000 && Number(value.toFixed(3))===value;

function cleanLabel(value: unknown,max: number) {
  if (typeof value!=='string') return null;
  const label=value.trim();
  return label && label.length<=max && !/[\u0000-\u001f\u007f]/.test(label) ? label : null;
}

function validAllergens(value: unknown) {
  if (value===null) return true;
  return Array.isArray(value) && value.length<=Object.keys(canteenAllergens).length
    && new Set(value).size===value.length
    && value.every(label=>typeof label==='string' && Object.hasOwn(canteenAllergens,label));
}

function canteenFailure(error: unknown,kind?: 'dish'|'stock') {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Canteen access is required.'},403);
  if (code==='40001') return academicReply({error:message||'Canteen records changed. Refresh and try again.'},409);
  if (code==='23505') return academicReply({error:kind==='dish'?
    'A dish with that name is already on this meal’s menu.':'An item with that name is already in this campus register.'},409);
  if (code==='22023' || code==='23514' || code==='23502' || code==='22003')
    return academicReply({error:'Check the Canteen details and try again.'},400);
  if (familyStorageMissing(error))
    return academicReply({error:'Canteen will be available after the database update.'},503);
  return academicReply({error:'Canteen records could not be reached. Try again shortly.'},503);
}

export async function GET(request: NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),date=params.get('date');
  const page=params.get('stockPage')??'0';
  if (!isUuid(workspaceId) || (campus!==null && !isCampus(campus)) || (date!==null && !isDate(date))
    || !/^\d{1,6}$/.test(page) || Number(page)>100000)
    return academicReply({error:'Choose a valid campus, menu date and stock page.'},400);

  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_canteen',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_today:academicToday(scope.state),p_date:date,p_stock_page:Number(page),
    });
    return error?canteenFailure(error):academicReply(data);
  } catch (error) {return canteenFailure(error)}
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id,revision,kind,archive=false}=body??{};
  if (!isUuid(workspaceId) || !isCampus(campusId) || !isUuid(id)
    || !Number.isInteger(revision) || revision<0 || revision>=2147483647
    || (kind!=='dish' && kind!=='stock') || typeof archive!=='boolean' || (archive && revision===0))
    return academicReply({error:'Choose a valid Canteen record and campus.'},400);

  const name=cleanLabel(body.name,100);
  const {date,meal,allergens,quantity,minimum}=body;
  const unit=cleanLabel(body.unit,32);
  if (kind==='dish') {
    const validDish=name && typeof meal==='string' && Object.hasOwn(canteenMeals,meal) && validAllergens(allergens);
    if (!isDate(date) || (!archive && !validDish))
      return academicReply({error:'Enter a dish name, meal, date and valid allergen labels.'},400);
  }
  if (kind==='stock' && !archive && (!name || !unit || !isQuantity(quantity) || !isQuantity(minimum)))
    return academicReply({error:'Enter an item, unit and non-negative quantities with up to three decimal places.'},400);

  try {
    const scope=await academicScope(workspaceId,'canteen');
    if (scope.failure) return scope.failure;
    const target={
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,p_archive:archive,p_name:archive?null:name,
    };
    const {error}=kind==='dish' ? await scope.admin.rpc('academyos_save_canteen_dish',{
      ...target,p_date:date,p_meal:archive?null:meal,p_allergens:archive?null:allergens,
    }) : await scope.admin.rpc('academyos_save_canteen_stock',{
      ...target,p_unit:archive?null:unit,p_quantity:archive?null:quantity,p_minimum:archive?null:minimum,
    });
    return error?canteenFailure(error,kind):academicReply({saved:true});
  } catch (error) {return canteenFailure(error,kind)}
}
