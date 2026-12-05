import type {NextRequest} from 'next/server';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {counsellingBody,counsellingError} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const classId = params.get('classId');
  const studentId = params.get('studentId');
  const page = medicalPage(params.get('page'));
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || page === null ||
    ((classId !== null || studentId !== null) && (!medicalRecordKey(classId) || !medicalRecordKey(studentId)))) {
    return academicReply({error:'Choose a valid Counselling referrals view.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_teacher_referrals',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_class:classId,p_student:studentId,p_page:page,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,classId,studentId,counsellorId,reason} = await counsellingBody(request);
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId)
    || typeof id !== 'string' || !workspaceIdPattern.test(id)
    || !medicalRecordKey(classId) || !medicalRecordKey(studentId) || !medicalRecordKey(counsellorId)
    || typeof reason !== 'string' || reason.trim().length<1 || reason.trim().length>1500) {
    return academicReply({error:'Choose a student and counsellor, and enter a reason of up to 1,500 characters.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_submit_counselling_referral',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_class:classId,p_student:studentId,p_recipient:counsellorId,p_reason:reason,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
