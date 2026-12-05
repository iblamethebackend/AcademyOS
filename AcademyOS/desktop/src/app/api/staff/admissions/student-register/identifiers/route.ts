import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {examSessionLimit,isStudentIdentifierKind,validIdentifierText,validStudentIdentifier} from '@/features/people/lib/student-identifiers';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'This identifier is already recorded at this school.'},409);
  if ((code==='22023' || code==='42501') && message) return academicReply({error:message},code==='42501'?403:400);
  if (familyStorageMissing(error)) return academicReply({error:'Student identifiers are waiting for the school database update.'},503);
  return academicReply({error:'Student identifiers could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const studentId = request.nextUrl.searchParams.get('studentId');
  if (!workspaceIdPattern.test(workspaceId) || !validIdentifierText(studentId,64))
    return academicReply({error:'Choose a valid student record.'},400);

  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_student_identifiers',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_student:studentId,
    });
    return error ? failure(error) : academicReply(data);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,studentId,kind,session,value,expected} = (await request.json().catch(()=>null)) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || !validIdentifierText(studentId,64))
    return academicReply({error:'Choose a valid student record.'},400);
  if (!isStudentIdentifierKind(kind) || typeof session!=='string' ||
      (kind==='board_roll' ? !validIdentifierText(session.trim(),examSessionLimit) : session!=='') ||
      (expected!==null && (typeof expected!=='string' || !workspaceIdPattern.test(expected))) ||
      (value===null ? expected===null : typeof value!=='string' || !validStudentIdentifier(kind,value.trim()))) {
    return academicReply({error:'Check the identifier and exam session.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_write_student_identifier',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_student:studentId,
      p_kind:kind,p_session:session.trim(),p_identifier:value?.trim() ?? null,p_expected:expected,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
