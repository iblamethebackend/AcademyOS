'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, UserRound } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty } from '@/components/ui/workspace-data';
import { adminCan, roleLabels } from '../lib/permissions';
import { formatDate, relativeTime } from '../lib/format';
import type { AdminRole, UserResult } from '../lib/types';
import { Badge, ConfirmSheet, DataTable, useAdminAction } from './ui';

type Pending = { user: UserResult; action: 'user.sign_out' | 'user.disable' | 'user.enable' } | null;

export function UsersView({ users, query, role, selfId }: { users: UserResult[]; query: string; role: AdminRole; selfId: string }) {
  const router = useRouter();
  const [value, setValue] = useState(query);
  const [pending, setPendingState] = useState<Pending>(null);
  const { run, busy, error, setError } = useAdminAction();
  const setPending = (next: Pending) => { setError(''); setPendingState(next); };
  const copy = pending && {
    'user.sign_out': { title: 'Sign ' + pending.user.email + ' out everywhere?', body: 'Ends every session on every device. They can sign in again straight away.', label: 'Sign out', success: 'Signed out of every device' },
    'user.disable': { title: 'Disable login for ' + pending.user.email + '?', body: 'Ends every session and blocks new sign-ins until you enable the account again.', label: 'Disable login', success: 'Login disabled' },
    'user.enable': { title: 'Enable login for ' + pending.user.email + '?', body: 'They can sign in again with their existing password or Google.', label: 'Enable login', success: 'Login enabled' },
  }[pending.action];

  return <div className="adm-page">
    <WorkspaceHeader title="Users" description="Find any account across every school, see where it belongs and control its sessions."/>
    <form className="adm-user-search" role="search" onSubmit={event => { event.preventDefault(); router.push('/admin/users' + (value.trim() ? '?q=' + encodeURIComponent(value.trim()) : '')); }}>
      <label className="search-input adm-search adm-search-lg"><Search size={16} aria-hidden="true"/><span className="app-sr-only">Email or name</span>
        <input type="search" value={value} onChange={event => setValue(event.target.value)} placeholder="Search by email or name" data-search-field/></label>
      <button type="submit" className="button primary">Search</button>
    </form>
    <p className="adm-muted adm-result-note">{query ? users.length + (users.length === 60 ? '+' : '') + ' accounts match “' + query + '”.' : 'Most recently signed-in accounts.'}</p>
    <DataTable<UserResult> label="Accounts" rows={users} rowKey={row => row.userId} defaultSort={{ key: 'active', dir: 'desc' }} pageSize={30}
      columns={[
        { key: 'account', label: 'Account', sort: row => row.email, render: row => <span className="adm-cell-person"><strong>{row.email}</strong>
          <small>{row.name || 'No name'}{row.confirmed ? '' : ', email not verified'}</small></span> },
        { key: 'schools', label: 'Schools and roles', render: row => row.memberships.length || row.platformRole ? <span className="adm-chips">
          {row.platformRole && <Badge tone="accent">{roleLabels[row.platformRole]}</Badge>}
          {row.memberships.map((m, index) => <Link key={index} className="adm-chip" href={'/admin/tenants/' + m.workspace_id}>{m.school}<small>{m.role}</small></Link>)}
        </span> : <span className="adm-muted">No school</span> },
        { key: 'active', label: 'Last active', sort: row => row.lastActiveAt ?? row.lastSignInAt ?? '', render: row => <span title={formatDate(row.lastSignInAt, true)}>{relativeTime(row.lastActiveAt ?? row.lastSignInAt)}</span> },
        { key: 'sessions', label: 'Sessions', align: 'end', sort: row => row.activeSessions, render: row => row.activeSessions },
        { key: 'status', label: 'Login', render: row => row.banned ? <Badge tone="critical">Disabled</Badge> : <Badge tone="good">Allowed</Badge> },
        { key: 'actions', label: '', align: 'end', render: row => row.userId === selfId ? <span className="adm-muted">You</span> : <span className="adm-row-actions">
          {adminCan(role, 'user.sign_out') && row.activeSessions > 0 && <button type="button" className="text-button" onClick={() => setPending({ user: row, action: 'user.sign_out' })}>Sign out</button>}
          {adminCan(role, 'user.disable') && (row.banned
            ? <button type="button" className="text-button" onClick={() => setPending({ user: row, action: 'user.enable' })}>Enable</button>
            : <button type="button" className="text-button adm-danger-text" onClick={() => setPending({ user: row, action: 'user.disable' })}>Disable</button>)}
        </span> },
      ]}
      empty={<AppEmpty icon={UserRound} title={query ? 'No accounts found' : 'No accounts yet'}>{query ? 'Check the spelling or search part of the email.' : 'Accounts appear once people sign up.'}</AppEmpty>}/>
    {pending && copy && <ConfirmSheet open onClose={() => setPending(null)} title={copy.title} description={copy.body} confirmLabel={copy.label}
      tone={pending.action === 'user.enable' ? 'primary' : 'danger'} busy={!!busy} error={error}
      onConfirm={async () => { if (await run(pending.action, { user_id: pending.user.userId }, { success: copy.success })) setPending(null); }}/>}
  </div>;
}
