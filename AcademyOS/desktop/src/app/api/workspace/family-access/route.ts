import type {NextRequest} from 'next/server';
import {familyEligible,familyEmail,familyRole,type FamilyAdminLink} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {hashInviteCode,newInviteCode} from '@/features/people/server/invite-codes';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (familyStorageMissing(error)) return academicReply({error:'Family access is waiting for the school database update.'},503);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'An active link already uses this email or student. Revoke an outdated link first.'},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  return academicReply({error:'Family access could not be updated. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const studentId = request.nextUrl.searchParams.get('studentId') ?? '';
  if (!workspaceIdPattern.test(workspaceId) || !studentId || studentId.length>64) return academicReply({error:'Choose a student record.'},400);
  try {
    const scope = await academicScope(workspaceId,'owner');
    if (scope.failure) return scope.failure;
    const student = scope.state.students.find(item=>item.id===studentId);
    if (!student) return academicReply({error:'This student record no longer exists.'},404);
    const {data,error} = await scope.admin.from('academyos_family_links').select('id,email,role,user_id,accepted_at,source_admission')
      .eq('workspace_id',workspaceId).eq('student_id',studentId).is('revoked_at',null).order('approved_at');
    if (error) throw error;
    const links:FamilyAdminLink[] = (data ?? []).map(item=>({
      id:item.id,email:item.email,role:item.role,status:item.accepted_at ? item.user_id ? 'Active' : 'Account removed'
        : item.source_admission ? 'Managed in Admissions' : 'Awaiting acceptance',
    }));
    return academicReply({links,guardian:familyEligible(scope.state,student,'guardian'),student:familyEligible(scope.state,student,'student')});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,id,studentId,action} = body ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      typeof studentId!=='string' || !studentId || studentId.length>64 || (action!=='add' && action!=='revoke' && action!=='resend'))
    return academicReply({error:'Choose a valid student access record.'},400);
  try {
    const scope = await academicScope(workspaceId,'owner');
    if (scope.failure) return scope.failure;
    if (action==='revoke') {
      const {error} = await scope.admin.from('academyos_family_links').update({revoked_at:new Date().toISOString(),revoked_by:scope.userId})
        .eq('workspace_id',workspaceId).eq('student_id',studentId).eq('id',id).is('revoked_at',null);
      return error ? failure(error) : academicReply({saved:true});
    }
    const student = scope.state.students.find(item=>item.id===studentId);
    const email = familyEmail(body.email);
    if (!student || !email || !familyRole(body.role) || (action==='add'&&body.approved!==true))
      return academicReply({error:'Enter the approved email and confirm this person’s access.'},400);
    if (!familyEligible(scope.state,student,body.role))
      return academicReply({error:'This student is ineligible for the selected portal under the school settings.'},400);
    if(action==='resend'){
      const {data,error}=await scope.admin.from('academyos_family_links').select('id,source_admission').eq('id',id).eq('workspace_id',workspaceId)
       .eq('student_id',studentId).eq('email',email).eq('role',body.role).is('accepted_at',null).is('revoked_at',null).maybeSingle();
      if(error)throw error;
      if(!data)return academicReply({error:'Only a pending family invitation can be resent.'},409);
      if(data.source_admission)return academicReply({error:'Generate a new code for this invitation in Admissions.'},409);
    }
    const inviteCode=newInviteCode();
    const {error} = await scope.admin.rpc('academyos_issue_family_code',{
      p_workspace:workspaceId,p_revision:scope.revision,p_owner:scope.userId,p_id:id,p_student:studentId,p_role:body.role,p_email:email,p_hash:hashInviteCode(inviteCode),
    });
    return error ? failure(error) : academicReply({saved:true,inviteCode});
  } catch (error) {
    return failure(error);
  }
}
