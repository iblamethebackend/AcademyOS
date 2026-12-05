import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyEmail,familyRole} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {hashInviteCode,newInviteCode} from '@/features/people/server/invite-codes';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'An active portal link already uses this email or student.'},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error)) return academicReply({error:'Family onboarding is waiting for the school database update.'},503);
  return academicReply({error:'Family onboarding could not be updated. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const admissionId = request.nextUrl.searchParams.get('admissionId') ?? '';
  if (!workspaceIdPattern.test(workspaceId) || !workspaceIdPattern.test(admissionId))
    return academicReply({error:'Choose an enrolled application.'},400);
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_admissions_family_onboarding',{
      p_workspace:workspaceId,p_revision:scope.revision,p_admission:admissionId,
    });
    if (error) return failure(error);
    if (!data) return academicReply({error:'This enrolled application is unavailable. Reload Admissions.'},404);
    return academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,admissionId,id,action,role,email,guardianConfirmed} = (await request.json().catch(()=>null)) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof admissionId!=='string' || !workspaceIdPattern.test(admissionId) || typeof id!=='string' ||
      !workspaceIdPattern.test(id) || !['create','send','cancel'].includes(action))
    return academicReply({error:'Choose a valid family invitation.'},400);
  const address = familyEmail(email);
  if (action==='create' && (!familyRole(role) || !address || (role==='guardian' && guardianConfirmed!==true)))
    return academicReply({error:'Enter a valid email and confirm guardian authority for parent access.'},400);
  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    const inviteCode = action==='send' || (action==='create' && role==='guardian') ? newInviteCode() : undefined;
    const {error} = await scope.admin.rpc('academyos_write_admissions_family_invite',{
      p_workspace:workspaceId,p_revision:scope.revision,p_admission:admissionId,p_actor:scope.userId,
      p_id:id,p_action:action,p_role:action==='create'?role:null,p_email:action==='create'?address:null,
      p_hash:inviteCode?hashInviteCode(inviteCode):null,
    });
    return error ? failure(error) : academicReply({saved:true,inviteCode});
  } catch (error) {
    return failure(error);
  }
}
