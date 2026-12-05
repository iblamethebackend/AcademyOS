'use client';

import { Shield } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, AppSection } from '@/components/ui/workspace-data';
import { adminCan, roleDescriptions, roleLabels } from '../lib/permissions';
import { formatDate, relativeTime } from '../lib/format';
import { adminRoles, type AdminIdentity, type PlatformAdmin } from '../lib/types';
import { Badge, ConfirmSheet, Field, Monogram, ReadOnlyNote, useAdminAction } from './ui';

export function TeamView({ admins, self, startInviting }: { admins: PlatformAdmin[]; self: AdminIdentity; startInviting: boolean }) {
  const manage = adminCan(self.role, 'admin.invite');
  const [inviting, setInvitingState] = useState(startInviting && manage);
  const [revoking, setRevoking] = useState<PlatformAdmin | null>(null);
  const { run, busy, error, setError } = useAdminAction();
  const setInviting = (value: boolean) => { setError(''); setInvitingState(value); };
  const groups = [
    { title: 'Active', rows: admins.filter(row => row.status === 'active') },
    { title: 'Invited', rows: admins.filter(row => row.status === 'pending') },
    { title: 'Revoked', rows: admins.filter(row => row.status === 'revoked') },
  ].filter(group => group.rows.length);

  return <div className="adm-page">
    <WorkspaceHeader title="Admin team" description="People at AcademyOS who can open this console. Invites activate when the person signs in with that email."
      actions={manage && <button type="button" className="button primary" onClick={() => setInviting(true)}>Invite admin</button>}/>
    {!manage && <ReadOnlyNote>Only super admins can change the admin team.</ReadOnlyNote>}
    <div className="adm-grid-wide">
      <div className="adm-stack">
        {groups.length ? groups.map(group => <AppSection key={group.title} title={group.title} description={group.rows.length + (group.rows.length === 1 ? ' person' : ' people')}>
          <ul className="adm-team">{group.rows.map(row => <li key={row.id}>
            <Monogram name={row.name || row.email}/>
            <span className="adm-team-who"><strong>{row.name || row.email}{row.id === self.id && <small> (you)</small>}</strong>
              <small>{row.name ? row.email : ''}{row.status === 'active' ? (row.name ? ', ' : '') + 'seen ' + relativeTime(row.lastSeenAt) : row.status === 'pending' ? 'Invited ' + formatDate(row.createdAt) : 'Revoked ' + formatDate(row.revokedAt)}</small></span>
            {manage && row.id !== self.id && row.status !== 'revoked'
              ? <label className="adm-team-role"><span className="app-sr-only">Role for {row.email}</span>
                <select value={row.role} disabled={!!busy} onChange={event => void run('admin.set_role', { id: row.id, role: event.target.value }, { success: 'Role changed to ' + roleLabels[event.target.value as PlatformAdmin['role']] })}>
                  {adminRoles.map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}
                </select></label>
              : <Badge tone={row.role === 'super_admin' ? 'accent' : 'neutral'}>{roleLabels[row.role]}</Badge>}
            {manage && row.id !== self.id && (row.status === 'revoked'
              ? <button type="button" className="text-button" disabled={!!busy} onClick={() => void run('admin.reinstate', { id: row.id }, { success: 'Access restored' })}>Reinstate</button>
              : <button type="button" className="text-button adm-danger-text" onClick={() => { setError(''); setRevoking(row); }}>{row.status === 'pending' ? 'Cancel invite' : 'Revoke'}</button>)}
          </li>)}</ul>
        </AppSection>) : <AppEmpty icon={Shield} title="No admins">Run the platform admin seed script to add the first super admin.</AppEmpty>}
        {error && !inviting && !revoking && <p className="adm-form-error" role="alert">{error}</p>}
      </div>
      <AppSection title="Roles" description="The database enforces these on every change.">
        <dl className="adm-roles">{adminRoles.map(role => <div key={role}><dt>{roleLabels[role]}</dt><dd>{roleDescriptions[role]}</dd></div>)}</dl>
      </AppSection>
    </div>
    <ConfirmSheet open={inviting} onClose={() => setInviting(false)} title="Invite an admin" confirmLabel="Send invite" busy={!!busy} error={error}
      description="They get console access the first time they sign in to AcademyOS with this verified email."
      onConfirm={async form => { if (await run('admin.invite', { email: String(form.get('email')).trim().toLowerCase(), name: form.get('name'), role: form.get('role') }, { success: 'Invite created' })) setInviting(false); }}>
      <Field label="Work email"><input name="email" type="email" required maxLength={254} autoComplete="off"/></Field>
      <Field label="Name"><input name="name" maxLength={120}/></Field>
      <Field label="Role"><select name="role" defaultValue="read_only">{adminRoles.map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></Field>
    </ConfirmSheet>
    <ConfirmSheet open={!!revoking} onClose={() => setRevoking(null)} tone="danger" confirmLabel={revoking?.status === 'pending' ? 'Cancel invite' : 'Revoke access'}
      title={(revoking?.status === 'pending' ? 'Cancel the invite for ' : 'Revoke console access for ') + (revoking?.email ?? '') + '?'}
      description="Their AcademyOS account keeps working for any schools they belong to." busy={!!busy} error={error}
      onConfirm={async () => { if (revoking && await run('admin.revoke', { id: revoking.id }, { success: 'Access revoked' })) setRevoking(null); }}/>
  </div>;
}
