import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {storesActions,storesCategories,storesQuantityLimit,type StoresAction} from '@/features/facilities/lib/facilities-stores';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
function text(value:unknown,max:number,min=1) {
  if (typeof value!=='string') return undefined;
  const clean=value.trim();
  return clean.length>=min&&clean.length<=max&&!/[\u0000-\u001f\u007f]/.test(clean)?clean:undefined;
}
const quantity=(value:unknown,min=0):value is number=>
  typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=storesQuantityLimit;

function storesError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='40001'&&message) return academicReply({error:message},409);
  if (code==='22023'&&message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This item code or entry is already in use. Reload the stock ledger.'},409);
  if (code==='23514'||code==='23502'||code==='22003') return academicReply({error:'Check the item details and whole-unit quantity.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The stock ledger is waiting for the school database update.'},503);
  return academicReply({error:'The stock ledger could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const p=request.nextUrl.searchParams;
  const workspaceId=p.get('workspaceId'),view=p.get('view')??'stock',campus=p.get('campus'),item=p.get('item');
  const filter=p.get('filter')??'all',query=text(p.get('q')??'',100,0),page=Number(p.get('page')??0);
  if (!uuid(workspaceId)||!['stock','history','summary'].includes(view)||!['all','low','out'].includes(filter)||
    (campus!==null&&!text(campus,64))||(item!==null&&(!uuid(item)||view==='summary'))||query===undefined||
    !Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid stock ledger view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='summary'?'director':'facilities');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_stores',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_campus:campus,p_item:item,p_filter:filter,p_query:query,p_page:page,p_today:academicToday(scope.state),
    });
    return error?storesError(error):academicReply(data);
  } catch(error) {return storesError(error)}
}

function valuesFor(action:StoresAction,body:Record<string,unknown>) {
  const {revision,minimum,category}=body;
  if (action!=='register'&&(typeof revision!=='number'||!Number.isInteger(revision)||revision<1||revision>=2147483647))
    throw new Error('Reload this item before saving.');
  if (action==='register'||action==='edit') {
    const name=text(body.name,100);
    if (!name||!quantity(minimum)) throw new Error('Enter an item name and a minimum stock level in whole units.');
    if (action==='edit') return {revision,name,minimum};
    const code=text(body.code,48),unit=text(body.unit,24),campusId=text(body.campusId,64);
    if (!code||!unit||!campusId||typeof category!=='string'||!Object.hasOwn(storesCategories,category))
      throw new Error('Choose a campus and enter an item code, category, and counting unit.');
    return {name,minimum,code,unit,campusId,category};
  }
  const note=text(body.note,240);
  if (!uuid(body.itemId)||!quantity(body.quantity,action==='count'?0:1)||!validTaskDate(body.occurredOn)||!note)
    throw new Error('Choose an item and enter a whole-unit quantity, date, and reason.');
  return {revision,itemId:body.itemId,quantity:body.quantity,occurredOn:body.occurredOn,note};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  const selected=storesActions.find(value=>value===action);
  if (!uuid(workspaceId)||!uuid(id)||!selected) return academicReply({error:'Choose a valid stock action.'},400);
  try {
    const scope=await academicScope(workspaceId,'facilities');
    if (scope.failure) return scope.failure;
    let values;
    try {values=valuesFor(selected,body)}
    catch(error) {return academicReply({error:error instanceof Error?error.message:'Check the stock details.'},400)}
    const {error}=await scope.admin.rpc('academyos_write_stores',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:selected,p_id:id,p_values:values,p_today:academicToday(scope.state),
    });
    return error?storesError(error):academicReply({saved:true});
  } catch(error) {return storesError(error)}
}
