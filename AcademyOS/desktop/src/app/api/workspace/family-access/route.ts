import type {NextRequest} from 'next/server';
import {familyEligible,familyEmail,familyRole,type FamilyAdminLink} from '@/lib/family-portals';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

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
    const {data,error} = await scope.admin.from('academyos_family_links').select('id,email,role,user_id,accepted_at')
      .eq('workspace_id',workspaceId).eq('student_id',studentId).is('revoked_at',null).order('approved_at');
    if (error) throw error;
    const links:FamilyAdminLink[] = (data ?? []).map(item=>({
      id:item.id,email:item.email,role:item.role,status:item.accepted_at ? item.user_id ? 'Active' : 'Account removed' : 'Awaiting acceptance',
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
      typeof studentId!=='string' || !studentId || studentId.length>64 || (action!=='add' && action!=='revoke'))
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
    if (!student || !email || !familyRole(body.role) || body.approved!==true)
      return academicReply({error:'Enter the approved email and confirm this person’s access.'},400);
    if (!familyEligible(scope.state,student,body.role))
      return academicReply({error:'This student is ineligible for the selected portal under the school settings.'},400);
    const {error} = await scope.admin.rpc('academyos_add_family_link',{
      p_workspace:workspaceId,p_revision:scope.revision,p_owner:scope.userId,p_id:id,p_student:studentId,p_role:body.role,p_email:email,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
