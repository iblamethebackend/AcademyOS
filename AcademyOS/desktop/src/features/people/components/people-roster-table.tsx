import { useState } from 'react';
import type { Department, Member, Student } from '@/features/school-setup/lib/model';
import type { SchoolDirectoryProfile } from '@/features/people/lib/school-directory';
import { suggestedDepartmentPrefix } from '@/features/people/lib/invitation-department';
import { DirectoryAvatar } from './school-directory';
import { Icon } from '@/shared/ui/icons';
import './people-roster-table.css';

type RosterProps = {
  tab: 'staff' | 'students';
  members: Member[];
  students: Student[];
  profiles: ReadonlyMap<string, SchoolDirectoryProfile>;
  departments: Department[];
  suggestions: string[];
  disabled: boolean;
  sending: boolean;
  onProfile: (memberId: string) => void;
  onAssign: (memberId: string, selection: string, name: string) => void;
  onResend: (member: Member) => void;
  onRevoke: (member: Member) => void;
  onManageRoles?: (member: Member) => void;
};

function PersonIdentity({ name, photoUrl, photo, email, onOpen }: {
  name: string; photoUrl?: string; photo?:Member['photo']; email?: string; onOpen?: () => void;
}) {
  const identity = <>
    <DirectoryAvatar name={name} photoUrl={photoUrl} photo={photo} />
    <span className="roster-name"><strong>{name}</strong>{email && <small>{email}</small>}</span>
  </>;
  return onOpen
    ? <button className="roster-person" type="button" aria-label={'View profile for ' + name} onClick={onOpen}>{identity}</button>
    : <div className="roster-person">{identity}</div>;
}

export function PeopleRosterTable({
  tab, members, students, profiles, departments, suggestions, disabled, sending,
  onProfile, onAssign, onResend, onRevoke, onManageRoles,
}: RosterProps) {
  const [page, setPage] = useState(0);
  const staff = tab === 'staff';
  const total = staff ? members.length : students.length;
  if (!total) return null;
  const limit = 30;
  const lastPage = Math.ceil(total / limit) - 1;
  const currentPage = Math.min(page, lastPage);
  const offset = currentPage * limit;
  const end = Math.min(offset + limit, total);
  const headings = staff ? ['Team member', 'Role', 'Department', 'Status'] : ['Student', 'Admission no.', 'Grade', 'Record'];
  return <div className="people-roster">
    <table className="roster-grid" aria-label={staff ? 'Team directory' : 'Student directory'}>
      <thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>
        {staff ? members.slice(offset, end).map(member => {
          const profile = profiles.get(member.id);
          return <tr key={member.id}>
            <td><PersonIdentity name={profile?.name || member.name} photoUrl={profile?.photoUrl} photo={member.photo} email={member.email}
              onOpen={profile ? () => onProfile(member.id) : undefined} /></td>
            <td data-label="Role"><div className="roster-role-stack">
              <span>{member.role}</span>
              {!!member.additionalRoles?.length&&<small>{member.additionalRoles.join(', ')}</small>}
              {onManageRoles&&member.status==='Active'&&<button type="button" className="text-button"
                aria-label={'Manage roles for '+member.name} disabled={disabled} onClick={()=>onManageRoles(member)}>Manage roles</button>}
            </div></td>
            <td data-label="Department">
              <div className="roster-select">
                <select aria-label={'Department for ' + member.name} value={member.departmentId || ''} disabled={disabled}
                  onChange={event => onAssign(member.id, event.target.value, member.name)}>
                  <option value="">No department</option>
                  {!!departments.length && <optgroup label="School departments">{departments.map(dept =>
                    <option key={dept.id} value={dept.id}>{dept.name}</option>)}</optgroup>}
                  {!!suggestions.length && <optgroup label="Suggested departments">{suggestions.map(name =>
                    <option key={name} value={suggestedDepartmentPrefix + name} disabled={departments.length >= 100}>{name}</option>)}</optgroup>}
                </select>
                <Icon name="down" size={12} />
              </div>
            </td>
            <td data-label="Status">
              <div className="roster-access">
                <span className="roster-status" data-status={member.status}>{member.status}</span>
                {member.status !== 'Active' && <div className="roster-invitation-actions">
                  <button type="button" onClick={() => onResend(member)} disabled={sending || disabled}>
                    {member.status === 'Revoked' ? 'Re-invite' : 'Resend'}
                  </button>
                  {member.status === 'Invited' && <button type="button" className="roster-revoke"
                    disabled={sending || disabled} onClick={() => onRevoke(member)}>Revoke</button>}
                </div>}
              </div>
            </td>
          </tr>;
        }) : students.slice(offset, end).map(student => <tr key={student.id}>
          <td><PersonIdentity name={student.name} /></td>
          <td data-label="Admission no.">{student.admissionNo}</td>
          <td data-label="Grade">{student.grade}</td>
          <td data-label="Record"><span className="roster-status">Ready for review</span></td>
        </tr>)}
      </tbody>
    </table>
    {lastPage > 0 && <nav className="app-pagination" aria-label="Directory pages">
      <span role="status">{offset + 1}–{end} of {total}</span>
      <button type="button" className="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
      <button type="button" className="button" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Next</button>
    </nav>}
  </div>;
}
