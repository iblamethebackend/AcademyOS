import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if ((code==='22023' || code==='42501') && message) return academicReply({error:message},code==='42501'?403:400);
  if (familyStorageMissing(error)) return academicReply({error:'Sibling priority is waiting for the school database update.'},503);
  return academicReply({error:'Sibling confirmation could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const admissionId = params.get('admissionId') ?? '';
  if (!workspaceIdPattern.test(workspaceId) || !workspaceIdPattern.test(admissionId)) {
    return academicReply({error:'Choose a valid application.'},400);
  }
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_admission_sibling',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_admission:admissionId,
    });
    if (error) return failure(error);
    return data===null ? academicReply({error:'This application is unavailable.'},404) : academicReply(data);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,admissionId,revision,action,studentId,relationshipConfirmed} = (await request.json().catch(()=>null)) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof admissionId!=='string' || !workspaceIdPattern.test(admissionId) ||
      !Number.isInteger(revision) || revision<1 || revision>2147483646 ||
      (action!=='confirm' && action!=='clear')) {
    return academicReply({error:'Choose a valid sibling confirmation.'},400);
  }
  if (action==='confirm' && (typeof studentId!=='string' || !studentId || studentId.length>64 ||
      /[\u0000-\u001f\u007f]/.test(studentId) || relationshipConfirmed!==true)) {
    return academicReply({error:'Choose an enrolled student and confirm the sibling relationship.'},400);
  }
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_write_admission_sibling',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_admission:admissionId,p_revision:revision,p_action:action,p_student:action==='confirm'?studentId:null,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
