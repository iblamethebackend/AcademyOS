'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty } from '@/components/ui/workspace-data';
import type { listAudit } from '../server/data';
import { actionLabel, formatDate, relativeTime } from '../lib/format';
import { roleLabels } from '../lib/permissions';
import type { AdminRole, AuditEntry } from '../lib/types';

type Log = Awaited<ReturnType<typeof listAudit>>;
type Filter = { action: string; actor: string; workspace: string; from: string; to: string };

const groups = [
  ['tenant', 'Schools'], ['subscription', 'Subscriptions'], ['invoice', 'Invoices'], ['plan', 'Plans'], ['flag', 'Feature flags'],
  ['announcement', 'Announcements'], ['admin', 'Admin team'], ['ticket', 'Support'], ['user', 'Accounts'],
];
const hidden = new Set(['created_at', 'updated_at', 'id', 'workspace_id']);

function changes(entry: AuditEntry) {
  const before = (entry.before && typeof entry.before === 'object' ? entry.before : {}) as Record<string, unknown>;
  const after = (entry.after && typeof entry.after === 'object' ? entry.after : {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => !hidden.has(key));
  return keys.filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map(key => ({ key, before: before[key], after: after[key], hadBefore: key in before, hasAfter: key in after }));
}
const show = (value: unknown) => value === null || value === undefined ? 'empty' : typeof value === 'object' ? JSON.stringify(value) : String(value);

export function AuditView({ log, filter, tenants }: { log: Log; filter: Filter; tenants: { id: string; name: string }[] }) {
  const router = useRouter();
  const query = (patch: Partial<Filter & { page: number }>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filter, page: 0, ...patch })) if (value) next.set(key, String(value));
    return '/admin/audit' + (next.toString() ? '?' + next : '');
  };
  const pages = Math.max(1, Math.ceil(log.total / 50));
  const narrowed = Object.values(filter).some(Boolean);

  return <div className="adm-page">
    <WorkspaceHeader title="Audit log" description="Every change made from this console, with who, when, where from and what changed. Entries cannot be edited."/>
    <form key={JSON.stringify(filter)} className="app-toolbar adm-toolbar adm-audit-filters" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      router.push(query(Object.fromEntries(['action', 'actor', 'workspace', 'from', 'to'].map(key => [key, String(form.get(key) ?? '')]))));
    }}>
      <label className="adm-filter"><span className="app-sr-only">Area</span><select name="action" defaultValue={filter.action}>
        <option value="">Every area</option>{groups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="adm-filter"><span className="app-sr-only">School</span><select name="workspace" defaultValue={filter.workspace}>
        <option value="">Every school</option>{tenants.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
      <label className="adm-filter"><span className="app-sr-only">Admin email</span><input name="actor" type="search" defaultValue={filter.actor} placeholder="Admin email"/></label>
      <label className="adm-filter adm-date"><span>From</span><input name="from" type="date" defaultValue={filter.from}/></label>
      <label className="adm-filter adm-date"><span>To</span><input name="to" type="date" defaultValue={filter.to}/></label>
      <button type="submit" className="button">Apply</button>
      {narrowed && <Link className="text-button" href="/admin/audit">Clear</Link>}
      <span className="adm-toolbar-count">{log.total.toLocaleString('en-IN')} entries</span>
    </form>
    {log.entries.length ? <ol className="adm-audit">{log.entries.map(entry => {
      const diff = changes(entry);
      return <li key={entry.id}>
        <details>
          <summary>
            <span className="adm-audit-what"><strong>{actionLabel(entry.action)}</strong>
              <small>{entry.workspaceId && log.schools[entry.workspaceId] ? log.schools[entry.workspaceId] : entry.targetType ? entry.targetType + ' ' + entry.targetId.slice(0, 8) : ''}</small></span>
            <span className="adm-audit-who">{entry.actorEmail}<small>{roleLabels[entry.actorRole as AdminRole] ?? entry.actorRole}</small></span>
            <time dateTime={entry.createdAt} title={formatDate(entry.createdAt, true)}>{relativeTime(entry.createdAt)}</time>
          </summary>
          <div className="adm-audit-body">
            <dl className="adm-kv adm-kv-compact">
              <div><dt>Action</dt><dd className="adm-mono">{entry.action}</dd></div>
              <div><dt>Target</dt><dd className="adm-mono">{entry.targetType} {entry.targetId}</dd></div>
              <div><dt>When</dt><dd>{formatDate(entry.createdAt, true)}</dd></div>
              <div><dt>IP address</dt><dd className="adm-mono">{entry.ip ?? 'Unknown'}</dd></div>
            </dl>
            {diff.length ? <table className="adm-diff"><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{diff.map(change => <tr key={change.key}><td className="adm-mono">{change.key}</td>
                <td><del>{change.hadBefore ? show(change.before) : 'not set'}</del></td><td><ins>{change.hasAfter ? show(change.after) : 'removed'}</ins></td></tr>)}</tbody></table>
              : <p className="adm-muted">No field changes recorded for this action.</p>}
          </div>
        </details>
      </li>;
    })}</ol> : <AppEmpty icon={History} title={narrowed ? 'No matching entries' : 'No admin activity yet'}>
      {narrowed ? 'Try a wider date range or another area.' : 'Changes made from the console appear here.'}</AppEmpty>}
    {pages > 1 && <nav className="adm-pagination" aria-label="Audit pages">
      <span>Page {log.page + 1} of {pages}</span>
      {log.page > 0 ? <Link className="icon-button" aria-label="Newer entries" href={query({ page: log.page - 1 })}><ChevronLeft size={16}/></Link> : <span className="icon-button" aria-hidden="true"><ChevronLeft size={16}/></span>}
      {log.page < pages - 1 ? <Link className="icon-button" aria-label="Older entries" href={query({ page: log.page + 1 })}><ChevronRight size={16}/></Link> : <span className="icon-button" aria-hidden="true"><ChevronRight size={16}/></span>}
    </nav>}
  </div>;
}
