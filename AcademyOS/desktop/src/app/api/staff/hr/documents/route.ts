import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {hrDocumentKinds,hrDocumentViews} from '@/features/hr/lib/hr';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const staffId=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=64
  &&!/[\u0000-\u001f\u007f]/.test(value);

function documentsError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose staff at one of your assigned campuses.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(code==='23505') return academicReply({error:'This document is already recorded. Open the existing record to update it.'},409);
  if(familyStorageMissing(error)) return academicReply({error:'Staff documents are waiting for the school database update.'},503);
  return academicReply({error:'Staff documents could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const staff=params.get('staffId');
  const view=params.get('view')??'reminders';
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(staff!==null&&!staffId(staff))||!Object.hasOwn(hrDocumentViews,view)
    ||!Number.isInteger(page)||page<0||page>10000) return academicReply({error:'Choose a valid staff document view.'},400);
  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_documents',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_staff:staff,
      p_day:academicToday(scope.state),p_view:view,p_page:page,
    });
    return error?documentsError(error):academicReply(data);
  } catch(error) {return documentsError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,staffId:staff,kind,title,expiresOn,archived,revision}=body??{};
  if(!uuid(workspaceId)||!uuid(id)||!staffId(staff)||typeof kind!=='string'||!Object.hasOwn(hrDocumentKinds,kind)
    ||typeof title!=='string'||!title.trim()||title.trim().length>100||/[\u0000-\u001f\u007f]/.test(title)
    ||!validTaskDate(expiresOn)||expiresOn.startsWith('0000')||typeof archived!=='boolean'
    ||!Number.isInteger(revision)||revision<0||revision>=2147483647)
    return academicReply({error:'Check the document type, name, and expiry date.'},400);
  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_document',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_staff:staff,p_id:id,p_kind:kind,p_title:title.trim(),p_expiry:expiresOn,p_archived:archived,p_document_revision:revision,
    });
    return error?documentsError(error):academicReply({saved:true});
  } catch(error) {return documentsError(error)}
}
