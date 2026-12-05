import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyNoticeArchiveLastPage,type DepartmentNotice,type FamilyNoticeArchiveRows} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {schoolDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function isId(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'This department notice is unavailable.'},403);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023') return academicReply({error:message||'Check the notice request.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Department notices are waiting for the school database update.'},503);
  return academicReply({error:'Department notices could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),page=params.get('page')??'0';
  if (!isId(workspaceId) || !/^\d{1,5}$/.test(page) || Number(page)>familyNoticeArchiveLastPage)
    return academicReply({error:'Choose a valid school and notice page.'},400);
  try {
    const scope=await academicScope(workspaceId,'staff');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_department_notices',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_page:Number(page),
    });
    if (error) return failure(error);
    const result=data as FamilyNoticeArchiveRows<DepartmentNotice>;
    const timezone=academicTimezone(scope.state);
    return academicReply({...result,notices:result.notices.map(({publishedAt,...notice})=>({
      ...notice,date:schoolDate(timezone,new Date(publishedAt)),
    }))});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {workspaceId,id,action}=payload??{};
  if (!isId(workspaceId) || !isId(id) || (action!=='read' && action!=='acknowledge'))
    return academicReply({error:'Choose a valid notice response.'},400);
  try {
    const scope=await academicScope(workspaceId,'staff');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_record_department_notice_receipt',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_id:id,p_action:action,
    });
    return error ? failure(error) : academicReply(data);
  } catch (error) {
    return failure(error);
  }
}
