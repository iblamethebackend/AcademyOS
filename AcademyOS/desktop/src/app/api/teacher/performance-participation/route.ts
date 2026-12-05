import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

function readError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  return academicReply({error:familyStorageMissing(error)
    ?'Shared participation lists are waiting for the school database update.'
    :'Shared participation lists could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId=request.nextUrl.searchParams.get('workspaceId') ?? '';
  const page=Number(request.nextUrl.searchParams.get('page') ?? '0');
  if (!workspaceIdPattern.test(workspaceId) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid school and page.'},400);
  try {
    const scope=await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    if (!scope.teacherId) return academicReply({error:'An active Teacher assignment is required.'},403);
    const {data,error}=await scope.admin.rpc('academyos_read_teacher_arts_participation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_teacher:scope.teacherId,p_today:academicToday(scope.state),p_page:page,
    });
    return error?readError(error):academicReply(data);
  } catch (error) {
    return readError(error);
  }
}
