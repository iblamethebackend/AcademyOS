import type {NextRequest} from 'next/server';
import {isCounsellingTheme} from '@/features/counselling/lib/counselling-leadership';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {counsellingBody,counsellingError} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const page = medicalPage(params.get('page'));
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || page===null) {
    return academicReply({error:'Choose a valid case themes page.'},400);
  }
  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_counselling_case_themes',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_page:page,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,studentId,theme,expected} = await counsellingBody(request);
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || !medicalRecordKey(studentId)
    || (theme!==null && !isCounsellingTheme(theme)) || (expected!==null && !isCounsellingTheme(expected))) {
    return academicReply({error:'Choose a reporting theme for an assigned student.'},400);
  }
  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_set_counselling_case_theme',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_student:studentId,p_theme:theme,p_expected:expected,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
