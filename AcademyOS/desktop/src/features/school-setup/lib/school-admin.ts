import { validCampusPhoto } from './campuses';
import { departmentTemplate } from './department-workspaces';
import type { State } from './model';
import { validCertificateFile } from './school-achievements';
import { assignedWorkspaceRoles, schoolAdminRole, type WorkspaceRoleConfiguration } from '@/features/people/lib/workspace-roles';

export { schoolAdminRole } from '@/features/people/lib/workspace-roles';
export type StoredWorkspaceConfiguration = WorkspaceRoleConfiguration & { setupActivity?: State['activity'] };

const setupFields = [
  'version', 'school', 'campuses', 'academic', 'members', 'students', 'brand',
  'completed', 'checks', 'domain', 'domainVerified', 'activated', 'pause',
  'deletionScheduled', 'retentionHold', 'departments', 'classes', 'achievements', 'parentTeacherReplyHours',
] as const satisfies readonly (keyof State)[];

function setupFieldsFrom(state: State) {
  return Object.fromEntries(setupFields.filter(key => Object.hasOwn(state, key)).map(key => [key, state[key]])) as Pick<State, (typeof setupFields)[number]>;
}

export function schoolAdminWorkspace<T extends { configuration: StoredWorkspaceConfiguration }>(row: T, ownerEmail: string | undefined) {
  const state = row.configuration;
  const members = state.members.map(member => ({
    ...member,
    role: ownerEmail && member.email.toLowerCase() === ownerEmail.toLowerCase() ? schoolAdminRole : member.role,
    additionalRoles: assignedWorkspaceRoles(state, member.id),
  }));
  return {
    ...row,
    configuration: { ...setupFieldsFrom(state), members, activity: state.setupActivity ?? [] },
    lockedDepartmentIds: [...new Set(state.departmentRecords?.map(record => record.departmentId))],
  };
}

export function hasOperationalChanges(state: State) {
  return Object.hasOwn(state, 'departmentRecords') || Object.hasOwn(state, 'staffTasks');
}

export function schoolAdminConfiguration(current: StoredWorkspaceConfiguration, draft: State, ownerEmail: string | undefined): StoredWorkspaceConfiguration {
  const assignedRoles = new Map(current.members.map(member => [member.id, member.role]));
  return {
    ...current,
    ...setupFieldsFrom(draft),
    // Role assignments are stored separately from the editable roster.
    members: draft.members.map(({additionalRoles: _display, ...member}) => ({
      ...member,
      role: assignedRoles.get(member.id) ?? (ownerEmail && member.email.toLowerCase() === ownerEmail.toLowerCase() ? schoolAdminRole : member.role),
    })),
    setupActivity: draft.activity,
  };
}

export function preservesDepartmentRecords(current: State, draft: State) {
  const locked = new Set(current.departmentRecords?.map(record => record.departmentId));
  const departments = new Map(draft.departments?.map(department => [department.id, department]));
  return (current.departments ?? []).every(department => {
    if (!locked.has(department.id)) return true;
    const edited = departments.get(department.id);
    return edited && departmentTemplate(edited).id === departmentTemplate(department).id;
  });
}

export type SetupFileTarget = { kind: 'logo' | 'certificate' } | { kind: 'campus'; campusId: string; newCampus?: boolean } | { kind: 'member'; memberId: string };

export function setupFileFolder(state: State, target: SetupFileTarget) {
  if (target.kind === 'logo') return 'school-logo';
  if (target.kind === 'certificate') return 'school-certificates';
  if (target.kind === 'member' && /^[a-z0-9_-]{1,64}$/i.test(target.memberId) &&
    (state.members.some(member => member.id === target.memberId) ||
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target.memberId)))return 'member-' + target.memberId;
  if ('campusId' in target && /^[a-z0-9_-]{1,64}$/i.test(target.campusId) &&
    (state.campuses.some(campus => campus.id === target.campusId) ||
      target.newCampus === true && state.campuses.length < 2000 &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target.campusId))) {
    return 'campus-' + target.campusId;
  }
}

export function validSetupUpload(target: SetupFileTarget, file: {name: string; size: number}) {
  return target.kind === 'certificate' ? validCertificateFile(file) : validCampusPhoto(file);
}

function setupFiles(state: State) {
  return [
    { attachment: state.brand.logo, folder: 'school-logo' },
    ...state.members.map(member => ({ attachment: member.photo, folder: 'member-' + member.id })),
    ...state.campuses.flatMap(campus => [
      { attachment: campus.photo, folder: 'campus-' + campus.id },
      ...(campus.photos ?? []).map(attachment => ({ attachment, folder: 'campus-' + campus.id })),
      { attachment: campus.logo, folder: 'campus-' + campus.id },
    ]),
    ...(state.achievements ?? []).map(achievement => ({ attachment: achievement.certificate, folder: 'school-certificates' })),
  ];
}

function scopedFile(path: string, workspaceId: string) {
  const [workspace, folder, file, extra] = path.split('/');
  return workspace === workspaceId && /^[a-z0-9_-]{1,80}$/i.test(folder) && extra === undefined &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|jpe?g|pdf)$/i.test(file);
}

export function hasSetupFile(state: State, path: string, workspaceId: string) {
  return scopedFile(path, workspaceId) &&
    setupFiles(state).some(({attachment}) => attachment?.storage === 'cloud' && attachment.path === path);
}

export function validSetupFileChanges(current: State, draft: State, workspaceId: string) {
  const previous = new Set(setupFiles(current).map(({ attachment }) => attachment?.path));
  return setupFiles(draft).every(({ attachment, folder }) => !attachment || previous.has(attachment.path) ||
    (attachment.storage === 'cloud' && scopedFile(attachment.path, workspaceId) &&
    attachment.path.startsWith(workspaceId + '/' + folder + '/')));
}
