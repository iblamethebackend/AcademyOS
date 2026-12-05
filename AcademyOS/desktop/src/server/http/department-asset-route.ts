import 'server-only';
import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {assetActions,assetCategories,assetConditions,assetViews,borrowerKinds,cleanArtsText,type AssetAction} from '@/features/arts/lib/performing-arts';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

import {sportsEquipmentCategories} from '@/features/sports/lib/sports-pe';

type EquipmentDepartment = 'performing-arts'|'sports';

const equipmentSettings = {
  'performing-arts': {scope:'performing_arts',categories:assetCategories,label:'Performing Arts'},
  sports: {scope:'sports',categories:sportsEquipmentCategories,label:'Sports & PE equipment'},
} as const;

function assetError(error:unknown,label:string) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This asset code is already in use or the asset is on loan.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the asset details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:label+' is waiting for the school database update.'},503);
  return academicReply({error:label+' records could not be reached. Try again shortly.'},503);
}

function includes(options:readonly string[],value:unknown) {
  return typeof value==='string' && options.includes(value);
}

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

export async function readDepartmentAssets(request:NextRequest,department:EquipmentDepartment) {
  const settings=equipmentSettings[department];
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view') ?? 'assets';
  const page=Number(params.get('page') ?? '0');
  const query=cleanArtsText(params.get('q') ?? '',100,0);
  const campus=params.get('campus');
  const kind=params.get('kind');
  if (!uuid(workspaceId) || (!Object.hasOwn(assetViews,view) && view!=='borrowers') || query===undefined ||
      !Number.isInteger(page) || page<0 || page>10000 || (campus!==null && !cleanArtsText(campus,64)) ||
      (view==='borrowers' && (!campus || !includes(borrowerKinds,kind))))
    return academicReply({error:'Choose a valid campus and asset view.'},400);
  try {
    const scope=await academicScope(workspaceId,settings.scope);
    if (scope.failure) return scope.failure;
    const common={p_workspace:workspaceId,p_department:department,p_member:scope.memberId,
      p_view:view,p_page:page,p_query:query,p_today:academicToday(scope.state),p_campus:campus,p_kind:kind};
    // The reservations variant names its revision argument p_revision (migration 20261126100000).
    const {data,error}=department==='performing-arts'
      ?await scope.admin.rpc('academyos_read_department_assets_with_reservations',{...common,p_revision:scope.revision})
      :await scope.admin.rpc('academyos_read_department_assets',{...common,p_config_revision:scope.revision});
    return error?assetError(error,settings.label):academicReply(data);
  } catch (error) {
    return assetError(error,settings.label);
  }
}

function assetValues(action:AssetAction,body:Record<string,unknown>,today:string,categories:readonly string[]) {
  const condition=body.condition;
  const validCondition=typeof condition==='string' && Object.hasOwn(assetConditions,condition);
  const revision=body.revision;
  const validRevision=typeof revision==='number' && Number.isInteger(revision) && revision>0 && revision<2147483647;
  if (action==='add' || action==='edit') {
    const name=cleanArtsText(body.name,100),code=cleanArtsText(body.code,48),location=cleanArtsText(body.location ?? '',100,0);
    const category=body.category,campusId=cleanArtsText(body.campusId,64);
    if (!name || !code || location===undefined || !includes(categories,category) ||
      (action==='add' && (!campusId || !validCondition)) || (action==='edit' && !validRevision))
      throw new Error('Enter a name, unique code, category and campus for this asset.');
    return {name,code,location,category,campusId,condition:action==='add'?condition:undefined,revision};
  }
  if (action==='checkout') {
    const {assetId,borrowerKind,dueOn}=body;
    const borrowerId=cleanArtsText(body.borrowerId,64);
    if (!uuid(assetId) || !includes(borrowerKinds,borrowerKind) || !borrowerId || !validTaskDate(dueOn) || dueOn<today)
      throw new Error('Choose a borrower and enter a due date on or after today.');
    return {assetId,borrowerKind,borrowerId,dueOn};
  }
  const note=cleanArtsText(body.note ?? '',240,0);
  if (!validCondition || note===undefined || ((condition==='needs_repair' || action==='condition') && !note))
    throw new Error('Choose the asset’s condition and add a note for a repair or condition change.');
  if (action==='condition' && (!uuid(body.assetId) || !validRevision)) throw new Error('Reload the asset register.');
  return {condition,note,assetId:action==='condition'?body.assetId:undefined,revision};
}

export async function writeDepartmentAsset(request:NextRequest,department:EquipmentDepartment) {
  const settings=equipmentSettings[department];
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  if (!uuid(workspaceId) || !uuid(id) || !includes(assetActions,action))
    return academicReply({error:'Choose a valid asset action.'},400);
  try {
    const scope=await academicScope(workspaceId,settings.scope);
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    let values;
    try { values=assetValues(action,body,today,settings.categories); }
    catch (error) { return academicReply({error:error instanceof Error?error.message:'Check the asset details.'},400); }
    const {error}=await scope.admin.rpc('academyos_write_department_asset',{
      p_workspace:workspaceId,p_config_revision:scope.revision,p_department:department,p_actor:scope.userId,
      p_member:scope.memberId,p_action:action,p_id:id,p_today:today,p_values:values,
    });
    return error?assetError(error,settings.label):academicReply({saved:true});
  } catch (error) {
    return assetError(error,settings.label);
  }
}
