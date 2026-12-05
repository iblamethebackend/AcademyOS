import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {examSessionLimit,isStudentIdentifierKind,validIdentifierText,validStudentIdentifier} from '@/features/people/lib/student-identifiers';
import {academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern,isUuid} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';
import {routeFailure} from '@/server/http/failure';

function failure(error:unknown) {
  return routeFailure(error,[
    {code:'40001',status:409,db:'only'},
    {code:'23505',status:409,error:'This identifier is already recorded at this school.'},
    {code:'22023',status:400,db:'only'},
    {code:'42501',status:403,db:'only'},
  ],{missing:'Student identifiers are waiting for the school database update.',unreachable:'Student identifiers could not be reached. Try again shortly.'});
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
  if (!isUuid(workspaceId) || !validIdentifierText(studentId,64))
    return academicReply({error:'Choose a valid student record.'},400);
  if (!isStudentIdentifierKind(kind) || typeof session!=='string' ||
      (kind==='board_roll' ? !validIdentifierText(session.trim(),examSessionLimit) : session!=='') ||
      (expected!==null && (!isUuid(expected))) ||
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
