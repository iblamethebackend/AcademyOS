import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {srNumberLimit,studentRegisterSearchLimit,type StudentRegisterAction} from '@/features/people/lib/student-register';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const usableText = (value:unknown,max:number):value is string =>
  typeof value==='string' && value.length>0 && value.length<=max && !/[\u0000-\u001f\u007f]/.test(value);
const validId = (value:unknown):value is string => usableText(value,64);

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='23505') return academicReply({error:'That SR number is already in use at this school.'},409);
  if (code==='40001' && message) return academicReply({error:message},409);
  if ((code==='22023' || code==='42501') && message) return academicReply({error:message},code==='42501'?403:400);
  if (familyStorageMissing(error)) return academicReply({error:'The Student Master Register is waiting for the school database update.'},503);
  return academicReply({error:'The Student Master Register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const studentId = params.get('studentId');
  const excludeStudent = params.get('excludeStudent');
  const search = params.get('q')?.trim() ?? '';
  const campus = params.get('campus');
  const page = Number(params.get('page') ?? '0');
  if (!workspaceIdPattern.test(workspaceId) || (studentId!==null && !validId(studentId)) ||
      (excludeStudent!==null && !validId(excludeStudent)) || (campus!==null && !validId(campus)) ||
      (search && !usableText(search,studentRegisterSearchLimit)) || !Number.isInteger(page) || page<0 || page>1000) {
    return academicReply({error:'Choose a valid student, campus or search.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_student_register',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_student:studentId,p_exclude:excludeStudent,p_query:search,p_campus:campus,p_page:page,
    });
    if (error) return failure(error);
    return data===null
      ? academicReply({error:'This student is unavailable at your assigned campuses.'},404)
      : academicReply(data);
  } catch (error) {
    return failure(error);
  }
}

function readAction(value:Record<string,unknown>):StudentRegisterAction|null {
  const {action,srNumber,previousSr,siblingId} = value;
  if (action==='set_sr' && typeof srNumber==='string' && usableText(srNumber.trim(),srNumberLimit)
      && (previousSr===null || usableText(previousSr,srNumberLimit))) {
    return {action,srNumber:srNumber.trim(),previousSr};
  }
  if ((action==='link_sibling' || action==='unlink_sibling') && validId(siblingId)) return {action,siblingId};
  return null;
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if (!body || typeof body.workspaceId!=='string' || !workspaceIdPattern.test(body.workspaceId) || !validId(body.studentId))
    return academicReply({error:'Choose a valid student record.'},400);
  const values = readAction(body);
  if (!values) return academicReply({error:'Enter a valid SR number or choose a sibling from the register.'},400);

  try {
    const scope = await academicScope(body.workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_write_student_register',{
      p_workspace:body.workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_student:body.studentId,p_action:values.action,
      p_sr:values.action==='set_sr' ? values.srNumber : null,
      p_previous_sr:values.action==='set_sr' ? values.previousSr : null,
      p_sibling:values.action==='set_sr' ? null : values.siblingId,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
