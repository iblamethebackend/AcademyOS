import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {facilitiesAssetActions,facilitiesAssetCategories,facilitiesAssetConditions,facilitiesServiceKinds,
  type FacilitiesAssetAction} from '@/features/facilities/lib/facilities-assets';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function text(value:unknown,max:number,min=1,multiline=false) {
  if (typeof value!=='string') return undefined;
  const trimmed=value.trim();
  const controls=multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return trimmed.length>=min && trimmed.length<=max && !controls.test(trimmed)?trimmed:undefined;
}

function assetError(error:unknown,action?:FacilitiesAssetAction) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:action==='schedule'||action==='edit_service'
    ?'This asset already has the same type of service scheduled on that date.'
    :'This asset tag or record is already in use at this campus.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the asset or service details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The asset register is waiting for the school database update.'},503);
  return academicReply({error:'The asset register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'assets';
  const campus=params.get('campus');
  const asset=params.get('asset');
  const query=text(params.get('q')??'',100,0);
  const page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !['assets','schedule','history','summary'].includes(view) ||
    (campus!==null && !text(campus,64)) || (asset!==null && (!uuid(asset)||view==='summary')) || query===undefined ||
    !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid facilities asset view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='summary'?'director':'facilities');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_facilities_assets',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_campus:campus,p_asset:asset,p_query:query,p_page:page,p_today:academicToday(scope.state),
    });
    return error?assetError(error):academicReply(data);
  } catch (error) {return assetError(error)}
}

function requireRevision(value:unknown) {
  if (typeof value!=='number' || !Number.isInteger(value) || value<1 || value>=2147483647)
    throw new Error('Reload this record before saving.');
  return value;
}

function assetValues(action:FacilitiesAssetAction,body:Record<string,unknown>) {
  const revision=action==='register'||action==='schedule'?undefined:requireRevision(body.revision);
  const {condition,category,kind,dueOn,completedOn,assetId}=body;
  if (action==='archive' || action==='restore' || action==='cancel') return {revision};
  if (action==='register' || action==='edit_asset') {
    const name=text(body.name,100),tag=text(body.tag,48),location=text(body.location,100);
    if (!name || !tag || !location || typeof category!=='string' || !Object.hasOwn(facilitiesAssetCategories,category) ||
      typeof condition!=='string' || !Object.hasOwn(facilitiesAssetConditions,condition))
      throw new Error('Enter the asset name, tag, location, category and condition.');
    const campusId=action==='register'?text(body.campusId,64):undefined;
    if (action==='register'&&!campusId) throw new Error('Choose a campus.');
    return {revision,name,tag,location,category,condition,campusId};
  }
  if (action==='schedule' || action==='edit_service') {
    const purpose=text(body.purpose,160);
    if (!purpose || typeof kind!=='string' || !Object.hasOwn(facilitiesServiceKinds,kind) || !validTaskDate(dueOn) ||
      (action==='schedule'&&!uuid(assetId)))
      throw new Error('Choose an asset and enter a service type, date, and description.');
    return {revision,kind,dueOn,purpose,assetId:action==='schedule'?assetId:undefined};
  }
  const note=text(body.note,400,1,true);
  if (!note || !validTaskDate(completedOn) || typeof condition!=='string' || !Object.hasOwn(facilitiesAssetConditions,condition))
    throw new Error('Enter a completion date, work performed, and current asset condition.');
  return {revision,assetRevision:requireRevision(body.assetRevision),completedOn,note,condition};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  const selected=facilitiesAssetActions.find(option=>option===action);
  if (!uuid(workspaceId) || !uuid(id) || !selected) return academicReply({error:'Choose a valid facilities action.'},400);
  try {
    const scope=await academicScope(workspaceId,'facilities');
    if (scope.failure) return scope.failure;
    let values;
    try {values=assetValues(selected,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the record details.'},400);}
    const {error}=await scope.admin.rpc('academyos_write_facilities_asset',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:selected,p_id:id,p_values:values,p_today:academicToday(scope.state),
    });
    return error?assetError(error,selected):academicReply({saved:true});
  } catch (error) {return assetError(error,selected)}
}
