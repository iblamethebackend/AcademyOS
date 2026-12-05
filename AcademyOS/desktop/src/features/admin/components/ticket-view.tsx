'use client';

import Link from 'next/link';
import { ChevronLeft, Lock } from 'lucide-react';
import { useState } from 'react';
import { AppEmpty, AppSection } from '@/components/ui/workspace-data';
import type { ticketDetail } from '../server/data';
import { adminCan } from '../lib/permissions';
import { formatDate, priorityMeta, relativeTime, ticketStatusMeta } from '../lib/format';
import { ticketPriorities, ticketStatuses, type AdminRole } from '../lib/types';
import { Badge, Field, KeyValues, ReadOnlyNote, useAdminAction } from './ui';

type Detail = NonNullable<Awaited<ReturnType<typeof ticketDetail>>>;

export function TicketView({ detail, role }: { detail: Detail; role: AdminRole }) {
  const { ticket, messages, admins } = detail;
  const { run, busy, error } = useAdminAction();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const editable = adminCan(role, 'ticket.update');
  const update = (patch: Record<string, unknown>, success: string) => void run('ticket.update', { id: ticket.id, ...patch }, { success });

  return <div className="adm-page">
    <Link href="/admin/support" className="adm-back"><ChevronLeft size={15}/>Support</Link>
    <header className="adm-entity-head">
      <div className="adm-entity-title"><h1>{ticket.subject}</h1>
        <p><Badge tone={ticketStatusMeta[ticket.status].tone}>{ticketStatusMeta[ticket.status].label}</Badge><span>#{ticket.number}</span>
          {ticket.workspaceId && <Link href={'/admin/tenants/' + ticket.workspaceId}>{ticket.schoolName}</Link>}<span>Opened {relativeTime(ticket.createdAt)}</span></p></div>
      {editable && <div className="app-page-actions">
        {ticket.status !== 'resolved' && ticket.status !== 'closed'
          ? <button type="button" className="button primary" disabled={!!busy} onClick={() => update({ status: 'resolved' }, 'Ticket resolved')}>Mark resolved</button>
          : <button type="button" className="button" disabled={!!busy} onClick={() => update({ status: 'open' }, 'Ticket reopened')}>Reopen</button>}
      </div>}
    </header>
    <div className="adm-grid-detail adm-grid-ticket">
      <AppSection title="Conversation" description={messages.length + (messages.length === 1 ? ' message' : ' messages')}>
        {messages.length ? <ol className="adm-thread">{messages.map(message => <li key={message.id} data-internal={message.internal || undefined}>
          <header><strong>{message.authorEmail}</strong>{message.internal && <Badge tone="warning"><Lock size={11}/> Internal</Badge>}
            <time dateTime={message.createdAt} title={formatDate(message.createdAt, true)}>{relativeTime(message.createdAt)}</time></header>
          <p>{message.body}</p>
        </li>)}</ol> : <AppEmpty compact title="No messages yet">Add the first reply below.</AppEmpty>}
        {adminCan(role, 'ticket.reply') ? <form className="adm-composer" onSubmit={async event => {
          event.preventDefault();
          if (await run('ticket.reply', { id: ticket.id, body, internal }, { success: internal ? 'Internal note added' : 'Reply recorded' })) { setBody(''); setInternal(false); }
        }}>
          <label className="app-sr-only" htmlFor="ticket-reply">Reply</label>
          <textarea id="ticket-reply" value={body} onChange={event => setBody(event.target.value)} maxLength={6000} required placeholder={internal ? 'Internal note for the AcademyOS team' : 'Reply to the school'}/>
          <div><label className="adm-check-row"><input type="checkbox" checked={internal} onChange={event => setInternal(event.target.checked)}/>Internal note</label>
            <button type="submit" className="button primary" disabled={!!busy || !body.trim()}>{busy ? 'Saving…' : internal ? 'Add note' : 'Send reply'}</button></div>
          {error && <p className="adm-form-error" role="alert">{error}</p>}
        </form> : <ReadOnlyNote/>}
      </AppSection>
      <AppSection title="Details">
        {editable ? <div className="adm-ticket-fields">
          <Field label="Status"><select value={ticket.status} disabled={!!busy} onChange={event => update({ status: event.target.value }, 'Status updated')}>
            {ticketStatuses.map(value => <option key={value} value={value}>{ticketStatusMeta[value].label}</option>)}</select></Field>
          <Field label="Priority"><select value={ticket.priority} disabled={!!busy} onChange={event => update({ priority: event.target.value }, 'Priority updated')}>
            {ticketPriorities.map(value => <option key={value} value={value}>{priorityMeta[value].label}</option>)}</select></Field>
          <Field label="Assignee"><select value={ticket.assigneeId ?? ''} disabled={!!busy} onChange={event => update({ assignee_id: event.target.value || null }, 'Assignee updated')}>
            <option value="">Unassigned</option>{admins.map(item => <option key={item.id} value={item.id}>{item.name || item.email}</option>)}</select></Field>
        </div> : null}
        <KeyValues items={[['Requester', ticket.requesterEmail || '-'], ['School', ticket.schoolName ?? 'None'], ['Created', formatDate(ticket.createdAt, true)], ['Updated', relativeTime(ticket.updatedAt)]]}/>
      </AppSection>
    </div>
  </div>;
}
