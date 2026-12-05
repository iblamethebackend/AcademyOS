import type {NextRequest} from 'next/server';
import { isSameOrigin } from '@/server/http/request-origin';
import { schoolAdminWorkspace, type StoredWorkspaceConfiguration } from '@/features/school-setup/lib/school-admin';
import { adminSupabase } from '@/server/supabase/admin';
import { serverSupabase } from '@/server/supabase/server';
import { linkedStaffUserId, ownedRosterMember } from '@/server/tenancy/staff';
import { additionalWorkspaceRoles, assignedWorkspaceRoles, readAdditionalWorkspaceRoles, schoolAdminRole, setWorkspaceRoles } from '@/features/people/lib/workspace-roles';
import { workspaceIdPattern } from '@/shared/lib/ids';
import { academicReply } from '@/server/http/reply';

const fields = 'id,slug,school_name,configuration,revision';
const validMemberId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 64;

async function assignmentTarget(workspaceId: string, memberId: string) {
  const client = await serverSupabase();
  const {data:{user},error:authError} = await client.auth.getUser();
  if (authError || !user?.email_confirmed_at) return {failure:academicReply({error:'Sign in with a verified School Admin account.'},401)};
  const admin = adminSupabase();
  const {data:row,error} = await admin.from('academyos_workspaces').select(fields)
    .eq('owner_id',user.id).eq('id',workspaceId).maybeSingle();
  if (error) throw error;
  if (!row) return {failure:academicReply({error:'Only this school’s admin can manage roles.'},403)};
  const state = row.configuration as StoredWorkspaceConfiguration;
  const member = state.members.find(person => person.id === memberId && person.status === 'Active');
  if (!member) return {failure:academicReply({error:'Choose an active person in this school.'},404)};
  const owner = ownedRosterMember(state,user.email)?.id === member.id;
  const userId = owner ? user.id : await linkedStaffUserId(workspaceId,member);
  if (!userId) return {failure:academicReply({error:'This person needs to accept their school invitation before you can add roles.'},409)};
  const primaryRole = owner ? schoolAdminRole : member.role;
  const assigned = assignedWorkspaceRoles(state,member.id,userId);
  const options = additionalWorkspaceRoles.filter(role => role !== primaryRole);
  return {admin,row,state,user,member,userId,primaryRole,assigned,options};
}

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const memberId = request.nextUrl.searchParams.get('memberId');
  if (!workspaceIdPattern.test(workspaceId) || !validMemberId(memberId)) return academicReply({error:'Choose a school and team member.'},400);
  try {
    const target = await assignmentTarget(workspaceId,memberId);
    if (target.failure) return target.failure;
    return academicReply({primaryRole:target.primaryRole,assigned:target.assigned,options:target.options});
  } catch {
    return academicReply({error:'The role assignments could not be loaded.'},503);
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(() => null);
  if (typeof body?.workspaceId !== 'string' || !workspaceIdPattern.test(body.workspaceId) ||
    !validMemberId(body.memberId) || !Number.isSafeInteger(body.revision) || body.revision < 1) return academicReply({error:'Choose a school and team member.'},400);
  const roles = readAdditionalWorkspaceRoles(body.roles);
  if (!roles) return academicReply({error:'Choose supported additional roles.'},400);
  try {
    const target = await assignmentTarget(body.workspaceId,body.memberId);
    if (target.failure) return target.failure;
    const {admin,row,state,user,member,userId,assigned,options} = target;
    const stale = () => academicReply({error:'The workspace changed. Reload before saving role assignments.'},409);
    if (row.revision !== body.revision) return stale();
    if (roles.some(role => !options.includes(role))) return academicReply({error:'Choose roles in addition to the primary role.'},400);
    if (roles.length === assigned.length && roles.every(role => assigned.includes(role)))
      return academicReply({workspace:schoolAdminWorkspace(row,user.email)});
    const now = new Date().toISOString();
    const configuration:StoredWorkspaceConfiguration = {
      ...state,
      roleAssignments:setWorkspaceRoles(state,member.id,userId,roles,now),
      setupActivity:[
        {id:crypto.randomUUID(),text:'Additional roles updated for '+member.name+'.'},
        ...(state.setupActivity??[]),
      ].slice(0,20),
    };
    const {data:updated,error} = await admin.from('academyos_workspaces')
      .update({configuration,revision:row.revision+1,updated_at:now})
      .eq('owner_id',user.id).eq('id',row.id).eq('revision',row.revision).select(fields).maybeSingle();
    if (error) throw error;
    if (!updated) return stale();
    return academicReply({workspace:schoolAdminWorkspace(updated,user.email)});
  } catch {
    return academicReply({error:'The role assignments could not be saved.'},503);
  }
}
