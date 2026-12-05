import {NextResponse,type NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {facilitiesActions,facilitiesFilters,facilitiesPhotoLimit,facilitiesPriorities,
  type FacilitiesAction,type FacilitiesOrder,type FacilitiesView} from '@/features/facilities/lib/facilities';
import {isSameOrigin} from '@/server/http/request-origin';
import {schoolFilesBucket} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope,type AcademicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function required(value:unknown,max:number,label:string,multiline=false) {
  const clean=typeof value==='string'?value.trim():'';
  const controls=multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  if (!clean || clean.length>max || controls.test(clean)) throw new Error('Enter '+label+'.');
  return clean;
}

function facilitiesError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This order was already recorded. Reload before trying again.'},409);
  if (code==='23502' || code==='23514') return academicReply({error:'Check the maintenance request details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Maintenance requests are waiting for the school database update.'},503);
  return academicReply({error:'Maintenance requests could not be reached. Try again shortly.'},503);
}

function readOrders(scope:AcademicScope,workspaceId:string,view:FacilitiesView,campus:string|null,filter:string,page:number,id:string|null) {
  return scope.admin.rpc('academyos_read_facilities',{
    p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:view==='summary'?null:scope.memberId,
    p_view:view,p_campus:campus,p_filter:filter,p_page:page,p_today:academicToday(scope.state),p_id:id,
  });
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'mine';
  const campus=params.get('campus');
  const filter=params.get('filter')??'all';
  const page=Number(params.get('page')??0);
  const photo=params.get('photo');
  if (!uuid(workspaceId) || (view!=='mine' && view!=='facilities' && view!=='summary') || !Object.hasOwn(facilitiesFilters,filter) ||
      (campus!==null && (!campus.trim() || campus.length>64 || campus.includes('\0'))) ||
      (photo!==null && (!uuid(photo) || view==='summary' || page!==0)) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid maintenance view.'},400);
  try {
    const scope=await academicScope(workspaceId,view==='mine'?'teacher':view==='summary'?'director':'facilities');
    if (scope.failure) return scope.failure;
    const {data,error}=await readOrders(scope,workspaceId,view,campus,filter,page,photo);
    if (error) return facilitiesError(error);
    if (photo) {
      const path=data?.records[0]?.photoPath;
      if (!path) return academicReply({error:'The completion photo could not be found.'},404);
      const signed=await scope.admin.storage.from(schoolFilesBucket).createSignedUrl(path,60);
      if (signed.error) return facilitiesError(signed.error);
      return NextResponse.redirect(signed.data.signedUrl,{headers:{'Cache-Control':'private, no-store'}});
    }
    return academicReply(data);
  } catch (error) {return facilitiesError(error)}
}

function valuesFor(action:FacilitiesAction,body:Record<string,unknown>) {
  const revision=typeof body.revision==='string'&&/^\d+$/.test(body.revision)?Number(body.revision):body.revision;
  if (action!=='report' &&
    (typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647))
    throw new Error('Reload this work order before saving.');
  if (action==='report' || action==='assign') {
    const priority=body.priority;
    if (typeof priority!=='string' || !Object.hasOwn(facilitiesPriorities,priority)) throw new Error('Choose a priority.');
    if (action==='assign') return {revision,priority,assignee:required(body.assignee,64,'an assignee')};
    return {
      priority,campusId:required(body.campusId,64,'a campus'),title:required(body.title,100,'a short issue title'),
      location:required(body.location,100,'the building and location'),description:required(body.description,600,'an issue description',true),
    };
  }
  if (action==='reopen' || action==='resolve')
    return {revision,note:required(body.note,400,action==='resolve'?'a resolution note':'a reopening reason',true)};
  return {revision};
}

async function readPhoto(value:unknown) {
  if (!(value instanceof File) || value.size<12 || value.size>facilitiesPhotoLimit) return null;
  const bytes=new Uint8Array(await value.arrayBuffer());
  const text=(start:number,end:number)=>String.fromCharCode(...bytes.subarray(start,end));
  if (bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return {bytes,extension:'jpg',contentType:'image/jpeg'};
  if ([137,80,78,71,13,10,26,10].every((byte,index)=>bytes[index]===byte)) return {bytes,extension:'png',contentType:'image/png'};
  if (text(0,4)==='RIFF' && text(8,12)==='WEBP') return {bytes,extension:'webp',contentType:'image/webp'};
  return null;
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const contentType=request.headers.get('content-type')??'';
  const multipart=contentType.startsWith('multipart/form-data');
  const body=multipart?await request.formData().then(data=>Object.fromEntries(data)).catch(()=>null)
    :await request.json().catch(()=>null);
  const {workspaceId,id,requestId,action}=body??{};
  const selected=facilitiesActions.find(option=>option===action);
  if (!uuid(workspaceId) || !uuid(id) || !uuid(requestId) || !selected || multipart!==(selected==='resolve'))
    return academicReply({error:'Choose a valid maintenance action.'},400);
  try {
    const scope=await academicScope(workspaceId,selected==='assign'||selected==='resolve'?'facilities':'teacher');
    if (scope.failure) return scope.failure;
    let values;
    try {values=valuesFor(selected,body)}
    catch (error) {return academicReply({error:error instanceof Error?error.message:'Check the work order details.'},400);}
    let photoPath:string|undefined;
    if (selected==='resolve') {
      const photo=await readPhoto(body.photo);
      if (!photo) return academicReply({error:'Add a JPEG, PNG, or WebP completion photo up to 3 MB.'},400);
      const {data,error}=await readOrders(scope,workspaceId,'facilities',null,'all',0,id);
      if (error) return facilitiesError(error);
      const order=data?.records[0] as (FacilitiesOrder & {photoPath:string|null})|undefined;
      if (!order) return academicReply({error:'Choose an assigned work order at your campus.'},404);
      photoPath=workspaceId.toLowerCase()+'/facilities/'+id.toLowerCase()+'/'+requestId.toLowerCase()+'.'+photo.extension;
      if (order.photoPath===photoPath) return academicReply({saved:true});
      if (order.revision!==values.revision || order.status!=='assigned')
        return academicReply({error:'This work order changed. Reload before resolving it.'},409);
      const bucket=scope.admin.storage.from(schoolFilesBucket);
      const upload=await bucket.upload(photoPath,photo.bytes,{contentType:photo.contentType,upsert:false});
      if (upload.error) {
        const exists=await bucket.exists(photoPath);
        if (exists.error || !exists.data) return academicReply({error:'The completion photo could not be uploaded. Try again.'},503);
      }
    }
    const {error}=await scope.admin.rpc('academyos_write_facilities',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:selected,p_id:id,p_request:requestId,p_values:{...values,...(photoPath?{photo:photoPath}:{})},
      p_today:academicToday(scope.state),
    });
    return error?facilitiesError(error):academicReply({saved:true});
  } catch (error) {return facilitiesError(error)}
}
