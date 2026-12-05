import 'server-only';
import { adminSupabase } from '@/server/supabase/admin';
import { readConfigurationFields, withConfiguration, withConfigurations } from './workspace-config';
import { classesForMember, schoolClassName } from '@/features/school-setup/lib/classes';
import {hasCustomTools,departmentStaffRole} from '@/features/custom-department/lib/custom-department';
import type { Member } from '@/features/school-setup/lib/model';
import { assignedWorkspaceRoles, operationalRoles, type WorkspaceRoleConfiguration } from '@/features/people/lib/workspace-roles';

const workspaceFields = 'id,owner_id,slug,school_name,revision';
type WorkspaceRow = { id: string; owner_id: string; slug: string; school_name: string; revision: number; configuration_hash?: string | null; configuration?: unknown };

export function ownedRosterMember(state: WorkspaceRoleConfiguration, email: string | undefined) {
  return email ? state.members.find(member => member.email.toLowerCase() === email.toLowerCase()) : undefined;
}

export async function linkedStaffUserId(workspaceId: string, member: Member) {
  const { data, error } = await adminSupabase().from('academyos_invitations').select('user_id')
    .eq('workspace_id', workspaceId).eq('member_id', member.id).eq('email', member.email.toLowerCase())
    .eq('status', 'accepted').maybeSingle();
  if (error) throw new Error('Unable to verify the linked staff account.');
  return data?.user_id as string | undefined;
}

type StaffSelection = { email?: string; allowedRoles?: readonly string[]; requiredRole?: string; preferredRole?: string };

export async function staffMembership(userId: string, slug?: string, workspaceId?: string, selection: StaffSelection = {}) {
  const admin = adminSupabase();
  // One round trip: accepted invitations with their school (inner join keeps only existing schools).
  const { data: invitations, error } = await readConfigurationFields(field => {
    let query = admin.from('academyos_invitations')
      .select(`workspace_id,member_id,email,workspace:academyos_workspaces!inner(${workspaceFields},${field})`)
      .eq('user_id', userId).eq('status', 'accepted').order('accepted_at', { ascending: false });
    if (workspaceId) query = query.eq('workspace_id', workspaceId);
    if (slug) query = query.eq('workspace.slug', slug);
    return query;
  });
  if (error) throw new Error('Unable to load school membership.');

  function membership(workspace: { id: string; owner_id: string; slug: string; school_name: string; configuration: unknown; revision: number }, member: Member, linked: boolean) {
    const state = workspace.configuration as WorkspaceRoleConfiguration;
    const roles = operationalRoles(state, member, userId, linked);
    const eligible = selection.allowedRoles ? selection.allowedRoles.filter(role => roles.includes(role)) : roles;
    if (!eligible.length || (selection.requiredRole && !eligible.includes(selection.requiredRole))) return null;
    const role = selection.requiredRole ?? (eligible.includes(selection.preferredRole ?? '') ? selection.preferredRole! : eligible[0]);
    return { workspace, state, member, roles, role };
  }

  if (invitations?.length) {
    const rows = invitations.flatMap(invite => {
      const embedded = invite.workspace as unknown;
      const row = (Array.isArray(embedded) ? embedded[0] : embedded) as WorkspaceRow | null;
      return row && row.id === invite.workspace_id ? [row] : [];
    });
    const schools = new Map((await withConfigurations([...new Map(rows.map(row => [row.id, row])).values()])).map(row => [row.id, row]));
    for (const invite of invitations) {
      const workspace = schools.get(invite.workspace_id);
      if (!workspace) continue;
      const state = workspace.configuration as WorkspaceRoleConfiguration;
      const member = state.members.find(person => person.id === invite.member_id && person.email.toLowerCase() === invite.email);
      if (!member) continue;
      const access = membership(workspace, member, true);
      if (access) return access;
    }
  }

  // Ownership only adds setup access. A signed-in owner needs an explicit operational assignment.
  if (!selection.email || !workspaceId) return null;
  const { data: ownedRow, error: ownerError } = await readConfigurationFields(field => {
    let query = admin.from('academyos_workspaces').select(`${workspaceFields},${field}`).eq('owner_id', userId).eq('id', workspaceId);
    if (slug) query = query.eq('slug', slug);
    return query.maybeSingle();
  });
  if (ownerError) throw new Error('Unable to load your school assignment.');
  const workspace = ownedRow && await withConfiguration(ownedRow as WorkspaceRow);
  if (!workspace) return null;
  const member = ownedRosterMember(workspace.configuration as WorkspaceRoleConfiguration, selection.email);
  return member ? membership(workspace, member, false) : null;
}

export function staffCampuses(state:WorkspaceRoleConfiguration,memberId:string) {
  return state.campuses.filter(campus=>campus.inChargeId===memberId || campus.staffIds?.includes(memberId));
}

export async function staffAccount(userId: string, slug?: string, workspaceId?: string, selection?: StaffSelection) {
  const membership = await staffMembership(userId, slug, workspaceId, selection);
  if (!membership) return null;
  const { workspace, state, member, role } = membership;
  const classes = classesForMember(state, member.id);
  return {
    workspaceId: workspace.id,
    school: workspace.school_name,
    schoolLogo: state.brand?.logo,
    schoolInitials: state.brand?.initials,
    slug: workspace.slug,
    member: { id: member.id, name: member.name, email: member.email, role },
    department: state.departments?.find(department => department.id === member.departmentId)?.name || 'Not assigned',
    hasCustomDepartment: (workspace.owner_id!==userId||membership.roles.includes(departmentStaffRole))&&
      hasCustomTools(state.departments?.find(item=>item.id===member.departmentId)),
    academicYear: state.academic.name,
    campuses: staffCampuses(state,member.id)
      .map(campus => ({ id: campus.id, name: campus.name, city: campus.city })),
    classes: classes.map(({ schoolClass, role: teachingRole, subjects, students }) => ({
      id: schoolClass.id, name: schoolClassName(schoolClass), grade: schoolClass.grade, section: schoolClass.section,
      room: schoolClass.room || '', campus: state.campuses.find(campus => campus.id === schoolClass.campusId)?.name || '',
      role: teachingRole, subjects,
      students: role === 'Teacher' ? students.map(student => ({ id: student.id, name: student.name, admissionNo: student.admissionNo, grade: student.grade })) : [],
    })),
    tasks: (state.staffTasks ?? []).filter(task => task.memberId === member.id).map(({id,title,description,dueDate,status}) => ({id,title,description,dueDate,status})),
  };
}

export async function directorOverview(userId: string, workspaceId?: string, email?: string) {
  const membership = await staffMembership(userId, undefined, workspaceId, { email, requiredRole: 'Director' });
  if (!membership) return null;
  const { workspace, state, member } = membership;
  const teachers = state.members.filter(person => person.status === 'Active' &&
    (person.role === 'Teacher' || assignedWorkspaceRoles(state, person.id).includes('Teacher'))).map(person => ({
    id: person.id,
    name: person.name,
    department: state.departments?.find(department => department.id === person.departmentId)?.name,
    campuses: state.campuses.filter(campus => campus.inChargeId === person.id || campus.staffIds?.includes(person.id)).map(campus => campus.name),
    tasks: (state.staffTasks ?? []).filter(task => task.memberId === person.id).map(({ id, title, description, dueDate, status }) => ({ id, title, description, dueDate, status })),
  }));
  return { workspaceId: workspace.id, school: workspace.school_name, name: member.name, year: state.academic.name, teachers,
    hasCustomDepartment:(workspace.owner_id!==userId||membership.roles.includes(departmentStaffRole))&&
      hasCustomTools(state.departments?.find(item=>item.id===member.departmentId)),
  };
}

export type StaffAccount = NonNullable<Awaited<ReturnType<typeof staffAccount>>>;
