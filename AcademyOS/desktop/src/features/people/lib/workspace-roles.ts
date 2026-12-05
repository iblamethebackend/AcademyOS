import {departmentStaffRole} from '@/features/custom-department/lib/custom-department';
import type { Member, State } from '@/features/school-setup/lib/model';
import {facilitiesRole} from '@/features/facilities/lib/facilities';
import {sportsRole} from '@/features/sports/lib/sports-pe';
import {transportRole} from '@/features/transport/lib/transport';
import {hrRole} from '@/features/hr/lib/hr';
import {medicalRole} from '@/features/medical/lib/medical-room';
import {counsellorRole} from '@/features/counselling/lib/counselling';
import {safeguardingLeadRole} from '@/features/counselling/lib/safeguarding';
import {schoolItRole} from '@/features/it/lib/school-it';
import {hostelRole} from '@/features/hostel/lib/hostel';
import {canteenRole} from '@/features/canteen/lib/canteen';
import {alumniRole} from '@/features/alumni/lib/alumni-outreach';
import {uniformBookStoreRole} from '@/features/store/lib/uniform-book-store';

export const schoolAdminRole = 'School Admin';
export const workspaceIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const additionalWorkspaceRoles = ['Teacher', 'Director', 'Science Labs', 'Performing Arts', sportsRole, facilitiesRole, transportRole, hrRole, medicalRole, counsellorRole, safeguardingLeadRole, schoolItRole, hostelRole, canteenRole, uniformBookStoreRole, alumniRole, departmentStaffRole] as const;
export type AdditionalWorkspaceRole = (typeof additionalWorkspaceRoles)[number];

type RoleAssignment = {
  memberId: string;
  userId: string;
  roles: AdditionalWorkspaceRole[];
  updatedAt: string;
};

export type WorkspaceRoleConfiguration = State & { roleAssignments?: RoleAssignment[] };

export function isAdditionalWorkspaceRole(role: unknown): role is AdditionalWorkspaceRole {
  return additionalWorkspaceRoles.some(option => option === role);
}

export function readAdditionalWorkspaceRoles(value: unknown) {
  if (!Array.isArray(value) || value.length > additionalWorkspaceRoles.length ||
    !value.every(isAdditionalWorkspaceRole) || new Set(value).size !== value.length) return null;
  return value;
}

function roleAssignments(state: WorkspaceRoleConfiguration) {
  return Array.isArray(state.roleAssignments) ? state.roleAssignments : [];
}

export function assignedWorkspaceRoles(state: WorkspaceRoleConfiguration, memberId: string, userId?: string) {
  const assignment = roleAssignments(state).find(row => row?.memberId === memberId && (!userId || row.userId === userId));
  return Array.isArray(assignment?.roles) ? [...new Set(assignment.roles.filter(isAdditionalWorkspaceRole))] : [];
}

export function setWorkspaceRoles(state: WorkspaceRoleConfiguration, memberId: string, userId: string, roles: AdditionalWorkspaceRole[], updatedAt: string) {
  const otherAssignments = roleAssignments(state).filter(row => row && row.memberId !== memberId);
  return roles.length ? [...otherAssignments, { memberId, userId, roles, updatedAt }] : otherAssignments;
}

export function operationalRoles(state: WorkspaceRoleConfiguration, member: Member, userId: string, linkedByInvitation: boolean) {
  if (member.status !== 'Active') return [];
  const primary = linkedByInvitation && member.role !== schoolAdminRole ? [member.role] : [];
  return [...new Set([...primary, ...assignedWorkspaceRoles(state, member.id, userId)])];
}

export function memberHasRole(member: Member, role: AdditionalWorkspaceRole) {
  return member.role === role || member.additionalRoles?.includes(role) === true;
}
