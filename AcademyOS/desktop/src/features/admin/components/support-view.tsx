'use client';

import { useRouter } from 'next/navigation';
import { LifeBuoy } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, SummaryStrip } from '@/components/ui/workspace-data';
import { adminCan } from '../lib/permissions';
import { priorityMeta, relativeTime, ticketStatusMeta } from '../lib/format';
import { ticketPriorities, ticketStatuses, type AdminIdentity, type PlatformAdmin, type Ticket } from '../lib/types';
import { Badge, ConfirmSheet, DataTable, Field, useAdminAction } from './ui';

export function SupportView({ tickets, admins, self, tenants, startCreating, initialSchool }: {
  tickets: Ticket[]; admins: PlatformAdmin[]; self: AdminIdentity; tenants: { id: string; name: string; owner: string }[]; startCreating: boolean; initialSchool: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(startCreating && adminCan(self.role, 'ticket.create'));
  const { run, busy, error, setError } = useAdminAction();
  const open = tickets.filter(row => row.status === 'open' || row.status === 'pending');
  return <div className="adm-page">
    <WorkspaceHeader title="Support" description="Conversations with schools, with internal notes the school never sees."
      actions={adminCan(self.role, 'ticket.create') && <button type="button" className="button primary" onClick={() => { setError(''); setCreating(true); }}>New ticket</button>}/>
    <SummaryStrip label="Tickets" entries={[
      { label: 'Open', value: String(tickets.filter(row => row.status === 'open').length) },
      { label: 'Waiting on school', value: String(tickets.filter(row => row.status === 'pending').length) },
      { label: 'Urgent or high', value: String(open.filter(row => row.priority === 'urgent' || row.priority === 'high').length), tone: open.some(row => row.priority === 'urgent') ? 'critical' : undefined },
      { label: 'Assigned to you', value: String(open.filter(row => row.assigneeId === self.id).length) },
    ]}/>
    <DataTable<Ticket> label="Tickets" rows={tickets} rowKey={row => row.id} rowHref={row => '/admin/support/' + row.id}
      search={row => ['#' + row.number, row.subject, row.schoolName ?? '', row.requesterEmail].join(' ')} searchLabel="Search tickets"
      initialFilters={{ status: 'active' }} defaultSort={{ key: 'updated', dir: 'desc' }}
      filters={[
        { id: 'status', label: 'Any status', options: [{ value: 'active', label: 'Open and waiting' }, ...ticketStatuses.map(value => ({ value, label: ticketStatusMeta[value].label }))],
          test: (row, value) => value === 'active' ? row.status === 'open' || row.status === 'pending' : row.status === value },
        { id: 'priority', label: 'Any priority', options: ticketPriorities.map(value => ({ value, label: priorityMeta[value].label })), test: (row, value) => row.priority === value },
        { id: 'assignee', label: 'Anyone', options: [{ value: 'me', label: 'Assigned to me' }, { value: 'none', label: 'Unassigned' }],
          test: (row, value) => value === 'me' ? row.assigneeId === self.id : !row.assigneeId },
      ]}
      columns={[
        { key: 'subject', label: 'Ticket', primary: true, sort: row => row.number, render: row => <span className="adm-cell-person"><strong>{row.subject}</strong>
          <small>#{row.number}{row.schoolName ? ', ' + row.schoolName : ''}</small></span> },
        { key: 'status', label: 'Status', sort: row => row.status, render: row => <Badge tone={ticketStatusMeta[row.status].tone}>{ticketStatusMeta[row.status].label}</Badge> },
        { key: 'priority', label: 'Priority', sort: row => ticketPriorities.indexOf(row.priority), render: row => <Badge tone={priorityMeta[row.priority].tone}>{priorityMeta[row.priority].label}</Badge> },
        { key: 'assignee', label: 'Assignee', sort: row => row.assigneeEmail ?? '', render: row => row.assigneeEmail ?? <span className="adm-muted">Unassigned</span> },
        { key: 'updated', label: 'Updated', sort: row => row.updatedAt, render: row => relativeTime(row.updatedAt) },
      ]}
      empty={<AppEmpty icon={LifeBuoy} title="No tickets">Open a ticket to track a conversation with a school.</AppEmpty>}/>
    <ConfirmSheet open={creating} onClose={() => setCreating(false)} title="New support ticket" confirmLabel="Open ticket" busy={!!busy} error={error}
      description="Log a request from a school. Replies are recorded on the ticket."
      onConfirm={async form => {
        const school = tenants.find(item => item.id === form.get('workspace_id'));
        const result = await run<{ id: string }>('ticket.create', {
          workspace_id: form.get('workspace_id') || null, subject: form.get('subject'), body: form.get('body'), priority: form.get('priority'),
          requester_email: form.get('requester_email') || school?.owner || '', assignee_id: form.get('assignee_id') || self.id,
        }, { success: 'Ticket opened', refresh: false });
        if (result?.id) router.push('/admin/support/' + result.id);
      }}>
      <Field label="School"><select name="workspace_id" defaultValue={initialSchool}><option value="">No school</option>
        {tenants.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></Field>
      <Field label="Subject"><input name="subject" required minLength={3} maxLength={160} placeholder="Cannot invite a new teacher"/></Field>
      <Field label="Requester email" hint="Defaults to the school owner."><input name="requester_email" type="email" maxLength={254}/></Field>
      <div className="adm-form-grid">
        <Field label="Priority"><select name="priority" defaultValue="normal">{ticketPriorities.map(value => <option key={value} value={value}>{priorityMeta[value].label}</option>)}</select></Field>
        <Field label="Assignee"><select name="assignee_id" defaultValue={self.id}>{admins.map(item => <option key={item.id} value={item.id}>{item.name || item.email}</option>)}</select></Field>
      </div>
      <Field label="First message"><textarea name="body" maxLength={6000} placeholder="What the school told us"/></Field>
    </ConfirmSheet>
  </div>;
}
