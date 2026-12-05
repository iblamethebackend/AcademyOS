import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {alumniCampus,alumniPayload,alumniText} from '@/features/alumni/lib/alumni-outreach';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
function failure(error:unknown){
 const {code}=(error??{}) as {code?:string};
 if(code==='42501')return academicReply({error:'An active Alumni & Outreach assignment for this campus is required.'},403);
 if(code==='40001')return academicReply({error:'The record or your assignments changed. Refresh before saving again.'},409);
 if(code==='23505')return academicReply({error:'This alumni email is already registered at this campus.'},409);
 if(['22023','23514','23502','22007','22008'].includes(code??''))return academicReply({error:'Check the record details and event dates.'},400);
 return academicReply({error:familyStorageMissing(error)?'Alumni & Outreach will be available after the database update.':'Alumni records could not be reached. Try again shortly.'},503);
}
export async function GET(request:NextRequest){
 const p=request.nextUrl.searchParams,workspaceId=p.get('workspaceId'),campus=p.get('campus'),view=p.get('view')??'directory',page=p.get('page')??'0';
 const query=alumniText(p.get('query')??'',100);
 if(!uuid(workspaceId)||(campus!==null&&!alumniCampus(campus))||!['directory','events'].includes(view)||query===null||!/^\d{1,6}$/.test(page)||Number(page)>100000)
  return academicReply({error:'Choose a valid campus, register and search.'},400);
 try{
  const scope=await academicScope(workspaceId,'alumni');if(scope.failure)return scope.failure;
  const {data,error}=await scope.admin.rpc('academyos_read_alumni',{p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus,p_view:view,p_query:query,p_page:Number(page)});
  return error?failure(error):academicReply(data);
 }catch(error){return failure(error)}
}
export async function POST(request:NextRequest){
 if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
 const body=await request.json().catch(()=>null);
 const {workspaceId,campusId,id,revision,view,archive=false}=body??{};
 if(!uuid(workspaceId)||!alumniCampus(campusId)||!uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647||
  !['directory','events'].includes(view)||typeof archive!=='boolean'||(archive&&(revision===0||view!=='directory')))
  return academicReply({error:'Choose a valid record and campus.'},400);
 const data=archive?{}:alumniPayload(view,body.data);
 if(!data)return academicReply({error:'Check the name, graduating batch, contact details and event dates.'},400);
 try{
  const scope=await academicScope(workspaceId,'alumni');if(scope.failure)return scope.failure;
  const {error}=await scope.admin.rpc(view==='directory'?'academyos_save_alumni_person':'academyos_save_alumni_event',{
   p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campusId,
   p_id:id,p_expected:revision,p_data:data,...(view==='directory'?{p_archive:archive}:{}),
  });
  return error?failure(error):academicReply({saved:true});
 }catch(error){return failure(error)}
}
