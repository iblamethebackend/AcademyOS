import type {NextRequest} from 'next/server';
import {academicToday} from '@/lib/academic-timetable';
import {assetActions,assetCategories,assetConditions,assetViews,borrowerKinds,type AssetAction} from '@/lib/performing-arts';
import {isSameOrigin} from '@/lib/request-origin';
import {validTaskDate} from '@/lib/staff-tasks';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

const department='performing-arts';

function assetError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This asset code is already in use or the asset is on loan.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the asset details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Performing Arts is waiting for the school database update.'},503);
  return academicReply({error:'Performing Arts records could not be reached. Try again shortly.'},503);
}

function cleanText(value:unknown,max:number,min=1) {
  if (typeof value!=='string') return undefined;
  const clean=value.trim();
  return clean.length>=min && clean.length<=max && !/[\u0000-\u001f\u007f]/.test(clean)?clean:undefined;
}

function includes(options:readonly string[],value:unknown) {
  return typeof value==='string' && options.includes(value);
}

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view') ?? 'assets';
  const page=Number(params.get('page') ?? '0');
  const query=cleanText(params.get('q') ?? '',100,0);
  const campus=params.get('campus');
  const kind=params.get('kind');
  if (!uuid(workspaceId) || (!Object.hasOwn(assetViews,view) && view!=='borrowers') || query===undefined ||
      !Number.isInteger(page) || page<0 || page>10000 || (campus!==null && !cleanText(campus,64)) ||
      (view==='borrowers' && (!campus || !includes(borrowerKinds,kind))))
    return academicReply({error:'Choose a valid campus and asset view.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_department_assets',{
      p_workspace:workspaceId,p_config_revision:scope.revision,p_department:department,p_member:scope.memberId,
      p_view:view,p_page:page,p_query:query,p_today:academicToday(scope.state),p_campus:campus,p_kind:kind,
    });
    return error?assetError(error):academicReply(data);
  } catch (error) {
    return assetError(error);
  }
}

function assetValues(action:AssetAction,body:Record<string,unknown>,today:string) {
  const condition=body.condition;
  const validCondition=typeof condition==='string' && Object.hasOwn(assetConditions,condition);
  const revision=body.revision;
  const validRevision=typeof revision==='number' && Number.isInteger(revision) && revision>0 && revision<2147483647;
  if (action==='add' || action==='edit') {
    const name=cleanText(body.name,100),code=cleanText(body.code,48),location=cleanText(body.location ?? '',100,0);
    const category=body.category,campusId=cleanText(body.campusId,64);
    if (!name || !code || location===undefined || !includes(assetCategories,category) ||
      (action==='add' && (!campusId || !validCondition)) || (action==='edit' && !validRevision))
      throw new Error('Enter a name, unique code, category and campus for this asset.');
    return {name,code,location,category,campusId,condition:action==='add'?condition:undefined,revision};
  }
  if (action==='checkout') {
    const {assetId,borrowerKind,dueOn}=body;
    const borrowerId=cleanText(body.borrowerId,64);
    if (!uuid(assetId) || !includes(borrowerKinds,borrowerKind) || !borrowerId || !validTaskDate(dueOn) || dueOn<today)
      throw new Error('Choose a borrower and enter a due date on or after today.');
    return {assetId,borrowerKind,borrowerId,dueOn};
  }
  const note=cleanText(body.note ?? '',240,0);
  if (!validCondition || note===undefined || ((condition==='needs_repair' || action==='condition') && !note))
    throw new Error('Choose the asset’s condition and add a note for a repair or condition change.');
  if (action==='condition' && (!uuid(body.assetId) || !validRevision)) throw new Error('Reload the asset register.');
  return {condition,note,assetId:action==='condition'?body.assetId:undefined,revision};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  if (!uuid(workspaceId) || !uuid(id) || !includes(assetActions,action))
    return academicReply({error:'Choose a valid asset action.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    let values;
    try { values=assetValues(action,body,today); }
    catch (error) { return academicReply({error:error instanceof Error?error.message:'Check the asset details.'},400); }
    const {error}=await scope.admin.rpc('academyos_write_department_asset',{
      p_workspace:workspaceId,p_config_revision:scope.revision,p_department:department,p_actor:scope.userId,
      p_member:scope.memberId,p_action:action,p_id:id,p_today:today,p_values:values,
    });
    return error?assetError(error):academicReply({saved:true});
  } catch (error) {
    return assetError(error);
  }
}
