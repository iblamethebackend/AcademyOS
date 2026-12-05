'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronLeft, Download, FileText, Lock, MapPin, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppEmpty, AppSection, InsetList, InsetRow, SummaryStrip } from '@/components/ui/workspace-data';
import type { TenantDetail } from '../server/data';
import { adminCan } from '../lib/permissions';
import {
  actionLabel, daysUntil, formatCount, formatDate, formatINR, invoiceStatusMeta, relativeTime, tenantStatusMeta, ticketStatusMeta,
} from '../lib/format';
import { type AdminRole, type Invoice, type TenantMember } from '../lib/types';
import { Badge, ConfirmSheet, DataTable, Field, KeyValues, Meter, Monogram, ReadOnlyNote, Segmented, useAdminAction } from './ui';
import { SubscriptionSheet } from './subscription-sheet';

type Tab = 'overview' | 'people' | 'billing' | 'features' | 'notes' | 'activity';
type SheetId = null | 'suspend' | 'reactivate' | 'trial' | 'plan' | 'deletion' | 'cancel-deletion' | 'invite' | 'subscription' | 'invoice';

function ActionMenu({ items }: { items: { label: string; onSelect: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);
  if (!items.length) return null;
  return <div className="adm-menu" ref={root}>
    <button type="button" className="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>Actions<ChevronDown size={14}/></button>
    {open && <div className="adm-menu-list" role="menu">
      {items.map(item => <button key={item.label} type="button" role="menuitem" data-danger={item.danger || undefined}
        onClick={() => { setOpen(false); item.onSelect(); }}>{item.label}</button>)}
    </div>}
  </div>;
}

export function TenantDetailView({ detail, tab, role }: { detail: TenantDetail; tab: Tab; role: AdminRole }) {
  const router = useRouter();
  const { tenant, subscription, school } = detail;
  const { run, busy, error, setError } = useAdminAction();
  const [sheet, setSheetState] = useState<SheetId>(null);
  const setSheet = (value: SheetId) => { setError(''); setSheetState(value); };
  const plan = detail.plans.find(item => item.id === tenant.planId) ?? null;
  const status = tenantStatusMeta[tenant.status];
  const blocked = tenant.status === 'suspended' || tenant.status === 'cancelled';
  const trialDays = daysUntil(tenant.trialEndsAt);
  const base = '/admin/tenants/' + tenant.id;
  const id = { workspace_id: tenant.id };
  const can = (action: string) => adminCan(role, action);

  async function act(action: Parameters<typeof run>[0], args: Record<string, unknown>, success: string) {
    const result = await run(action, { ...id, ...args }, { success });
    if (result) setSheet(null);
    return result;
  }

  const menu = [
    can('tenant.extend_trial') && { label: 'Extend trial', onSelect: () => setSheet('trial') },
    can('tenant.change_plan') && { label: 'Change plan', onSelect: () => setSheet('plan') },
    can('subscription.upsert') && { label: 'Edit subscription', onSelect: () => setSheet('subscription') },
    can('tenant.resend_owner_invite') && { label: 'Resend owner sign-in email', onSelect: () => setSheet('invite') },
    can('tenant.cancel_deletion') && tenant.deletionScheduledFor && { label: 'Cancel scheduled deletion', onSelect: () => setSheet('cancel-deletion') },
    can('tenant.reactivate') && blocked && !tenant.deletionScheduledFor && { label: 'Reactivate school', onSelect: () => setSheet('reactivate') },
    can('tenant.suspend') && !blocked && { label: 'Suspend school', onSelect: () => setSheet('suspend'), danger: true },
    can('tenant.schedule_deletion') && !tenant.deletionScheduledFor && { label: 'Cancel and schedule deletion', onSelect: () => setSheet('deletion'), danger: true },
  ].filter(Boolean) as { label: string; onSelect: () => void; danger?: boolean }[];

  return <div className="adm-page">
    <Link href="/admin/tenants" className="adm-back"><ChevronLeft size={15}/>Schools</Link>
    <header className="adm-entity-head">
      <Monogram name={tenant.schoolName} color={school.brandColor}/>
      <div className="adm-entity-title">
        <h1>{tenant.schoolName}</h1>
        <p><Badge tone={status.tone}>{status.label}</Badge><span>{tenant.planName ?? 'No plan'}</span><span>{school.slug}</span>
          <span>Joined {formatDate(tenant.createdAt)}</span></p>
      </div>
      <div className="app-page-actions">
        {can('tenant.export') && <a className="button" href={'/api/admin/tenants/' + tenant.id + '/export'} download><Download size={15}/>Export</a>}
        <ActionMenu items={menu}/>
      </div>
    </header>

    {blocked && <div className="adm-callout" data-tone="critical" role="status"><ShieldAlert size={18}/>
      <div><strong>{tenant.status === 'cancelled' ? 'Cancelled' : 'Suspended'}{subscription?.suspendedAt ? ' ' + relativeTime(subscription.suspendedAt) : ''}</strong>
        <p>{subscription?.suspendedReason ?? 'No reason recorded.'}{tenant.deletionScheduledFor ? ' Data is scheduled for deletion on ' + formatDate(tenant.deletionScheduledFor) + '.' : ''} Staff, families and the owner see a suspended screen.</p></div>
      {can('tenant.reactivate') && !tenant.deletionScheduledFor && <button type="button" className="button" onClick={() => setSheet('reactivate')}>Reactivate</button>}
      {can('tenant.cancel_deletion') && tenant.deletionScheduledFor && <button type="button" className="button" onClick={() => setSheet('cancel-deletion')}>Cancel deletion</button>}
    </div>}
    {!blocked && tenant.status === 'trialing' && trialDays !== null && trialDays <= 7 && <div className="adm-callout" data-tone="warning" role="status"><Lock size={18}/>
      <div><strong>{trialDays < 0 ? 'Trial ended ' + relativeTime(tenant.trialEndsAt) : 'Trial ends ' + relativeTime(tenant.trialEndsAt)}</strong>
        <p>{trialDays < 0 ? 'The school is read-only until a plan is active.' : 'The workspace becomes read-only when the trial ends.'}</p></div>
      {can('tenant.extend_trial') && <button type="button" className="button" onClick={() => setSheet('trial')}>Extend trial</button>}
    </div>}

    <Segmented label="School sections" items={[
      { href: base, label: 'Overview', current: tab === 'overview' },
      { href: base + '?tab=people', label: 'People', current: tab === 'people', count: detail.members.length },
      { href: base + '?tab=billing', label: 'Billing', current: tab === 'billing', count: detail.invoices.length },
      { href: base + '?tab=features', label: 'Features', current: tab === 'features' },
      { href: base + '?tab=notes', label: 'Notes', current: tab === 'notes', count: detail.notes.length },
      { href: base + '?tab=activity', label: 'Activity', current: tab === 'activity' },
    ]}/>

    {tab === 'overview' && <>
      <SummaryStrip label="Snapshot" entries={[
        { label: 'Students', value: formatCount(tenant.students) },
        { label: 'Staff', value: formatCount(tenant.staff) },
        { label: 'Campuses', value: formatCount(tenant.campuses) },
        { label: 'Accounts', value: formatCount(tenant.users), note: tenant.activeUsers30d + ' active in 30 days' },
        { label: 'Last active', value: relativeTime(tenant.lastActiveAt) },
        { label: 'Monthly value', value: formatINR(tenant.monthlyValue), note: tenant.billingCycle === 'yearly' ? 'Billed yearly' : 'Billed monthly' },
      ]}/>
      <div className="adm-grid-detail">
        <div className="adm-stack">
          <AppSection title="Usage against plan" description={plan ? plan.name + ' plan limits' : 'No plan assigned, so no limits apply.'}>
            <div className="adm-meters">
              <Meter label="Students" used={tenant.students} limit={plan?.maxStudents ?? null}/>
              <Meter label="Staff seats" used={tenant.staff} limit={subscription?.seats ?? plan?.maxStaff ?? null}/>
              <Meter label="Campuses" used={tenant.campuses} limit={plan?.maxCampuses ?? null}/>
              <Meter label="Storage" used={Math.round(detail.storageBytes / 1e7) / 100} limit={plan?.storageGb ?? null} unit=" GB"/>
            </div>
          </AppSection>
          <AppSection title="School profile" description="Read-only snapshot from the school's own setup.">
            <KeyValues items={[
              ['Legal name', school.legalName || '-'], ['Board', school.board || '-'], ['Office email', school.email || '-'],
              ['Phone', school.phone || '-'], ['Address', school.address || '-'], ['Timezone', school.timezone || '-'],
              ['Academic year', school.academicYear || '-'], ['Grades, classes, departments', `${school.grades}, ${school.classes}, ${school.departments}`],
            ]}/>
          </AppSection>
          <AppSection title="Campuses">
            {detail.campuses.length ? <InsetList label="Campuses">{detail.campuses.map(campus =>
              <InsetRow key={campus.id} icon={<MapPin size={16}/>} title={campus.name} detail={[campus.city, campus.address].filter(Boolean).join(', ')} value={campus.code}/>)}
            </InsetList> : <AppEmpty compact title="No campuses">This school has not added a campus yet.</AppEmpty>}
          </AppSection>
        </div>
        <div className="adm-stack">
          <AppSection title="Plan and subscription" actions={can('subscription.upsert') && <button type="button" className="text-button" onClick={() => setSheet('subscription')}>Edit</button>}>
            <KeyValues items={[
              ['Plan', tenant.planName ?? 'None'], ['Status', <Badge key="s" tone={status.tone}>{status.label}</Badge>],
              ['Billing', subscription ? (subscription.billingCycle === 'yearly' ? 'Yearly' : 'Monthly') + (subscription.discountPercent ? ', ' + subscription.discountPercent + '% off' : '') : '-'],
              ['Current period', subscription?.currentPeriodStart ? formatDate(subscription.currentPeriodStart) + ' to ' + formatDate(subscription.currentPeriodEnd) : '-'],
              ['Trial ends', subscription?.trialEndsAt ? formatDate(subscription.trialEndsAt) : '-'],
              ['Seats', subscription?.seats != null ? formatCount(subscription.seats) : 'Plan default'],
              ['Billing email', subscription?.billingEmail || tenant.ownerEmail],
              ['Outstanding', formatINR(tenant.outstanding)],
            ]}/>
          </AppSection>
          <AppSection title="Owner" actions={can('tenant.resend_owner_invite') && <button type="button" className="text-button" onClick={() => setSheet('invite')}>Resend sign-in</button>}>
            <KeyValues items={[['Name', tenant.ownerName || '-'], ['Email', tenant.ownerEmail], ['Last active', relativeTime(detail.members.find(m => m.kind === 'owner')?.lastActiveAt ?? null)]]}/>
          </AppSection>
          <AppSection title="Recent setup activity">
            {detail.recentSetup.length ? <ul className="adm-timeline">{detail.recentSetup.map(item => <li key={item.id}>{item.text}</li>)}</ul>
              : <AppEmpty compact title="No setup activity">Setup steps appear here as the school completes them.</AppEmpty>}
          </AppSection>
        </div>
      </div>
    </>}

    {tab === 'people' && <AppSection title="Members" description="Owner, staff and family accounts linked to this school.">
      <DataTable<TenantMember> label="Members" rows={detail.members} rowKey={row => row.kind + row.memberId}
        search={row => [row.name, row.email, row.role].join(' ')} searchLabel="Search people"
        filters={[{ id: 'kind', label: 'Everyone', options: [{ value: 'owner', label: 'Owner' }, { value: 'staff', label: 'Staff' }, { value: 'family', label: 'Families' }], test: (row, value) => row.kind === value }]}
        defaultSort={{ key: 'active', dir: 'desc' }}
        columns={[
          { key: 'name', label: 'Person', sort: row => row.name.toLowerCase(), render: row => <span className="adm-cell-person"><strong>{row.name || row.email}</strong><small>{row.email}</small></span> },
          { key: 'role', label: 'Role', sort: row => row.role, render: row => row.role },
          { key: 'status', label: 'Status', render: row => row.banned ? <Badge tone="critical">Login disabled</Badge> : !row.userId ? <Badge>Not joined</Badge> : <Badge tone="good">{row.status || 'Active'}</Badge> },
          { key: 'active', label: 'Last active', sort: row => row.lastActiveAt ? new Date(row.lastActiveAt).getTime() : null, render: row => relativeTime(row.lastActiveAt) },
          { key: 'open', label: '', align: 'end', render: row => row.userId ? <Link className="text-button" href={'/admin/users?q=' + encodeURIComponent(row.email)}>Account</Link> : null },
        ]}
        empty={<AppEmpty compact title="No members">Nobody has been added to this school yet.</AppEmpty>}/>
    </AppSection>}

    {tab === 'billing' && <AppSection title="Invoices" actions={can('invoice.create') && <button type="button" className="button primary" onClick={() => setSheet('invoice')}>Draft invoice</button>}>
      <DataTable<Invoice> label="Invoices" rows={detail.invoices} rowKey={row => row.id} rowHref={row => '/admin/invoices/' + row.id}
        defaultSort={{ key: 'created', dir: 'desc' }}
        columns={[
          { key: 'number', label: 'Invoice', primary: true, sort: row => row.number, render: row => <strong className="adm-mono">{row.number}</strong> },
          { key: 'status', label: 'Status', render: row => { const meta = invoiceStatusMeta[row.overdue ? 'overdue' : row.status]; return <Badge tone={meta.tone}>{meta.label}</Badge>; } },
          { key: 'total', label: 'Total', align: 'end', sort: row => row.total, render: row => formatINR(row.total) },
          { key: 'due', label: 'Due', sort: row => row.dueDate ?? '', render: row => formatDate(row.dueDate) || '-' },
          { key: 'created', label: 'Created', sort: row => row.createdAt, render: row => formatDate(row.createdAt) },
        ]}
        empty={<AppEmpty compact icon={FileText} title="No invoices">Draft the first invoice for this school.</AppEmpty>}/>
    </AppSection>}

    {tab === 'features' && <AppSection title="Feature flags" description="Global default, then the plan, then this school's override.">
      {!can('tenant.flag_set') && <ReadOnlyNote/>}
      {detail.flags.length ? <div className="adm-table-scroll"><table className="adm-table" aria-label="Feature flags">
        <thead><tr><th>Flag</th><th>Default</th><th>Plan</th><th>Override</th><th data-align="end">Effective</th></tr></thead>
        <tbody>{detail.flags.map(flag => {
          const override = detail.overrides.find(item => item.flagKey === flag.key);
          const planValue = plan?.features[flag.key];
          return <tr key={flag.key}>
            <td data-label="Flag"><span className="adm-cell-person"><strong>{flag.name}</strong><small className="adm-mono">{flag.key}</small></span></td>
            <td data-label="Default">{flag.defaultEnabled ? 'On' : 'Off'}</td>
            <td data-label="Plan">{planValue === undefined ? <span className="adm-muted">Inherit</span> : planValue ? 'On' : 'Off'}</td>
            <td data-label="Override">{can('tenant.flag_set') ? <select aria-label={'Override for ' + flag.name} value={override ? String(override.enabled) : ''} disabled={!!busy}
              onChange={event => void run('tenant.flag_set', { ...id, key: flag.key, enabled: event.target.value === '' ? null : event.target.value === 'true' },
                { success: 'Override saved' })}>
              <option value="">Inherit</option><option value="true">On</option><option value="false">Off</option>
            </select> : override ? (override.enabled ? 'On' : 'Off') : 'Inherit'}</td>
            <td data-label="Effective" data-align="end"><Badge tone={detail.features[flag.key] ? 'good' : 'neutral'}>{detail.features[flag.key] ? 'On' : 'Off'}</Badge></td>
          </tr>;
        })}</tbody>
      </table></div> : <AppEmpty compact title="No feature flags">Create flags under Product, Feature flags.</AppEmpty>}
      {error && tab === 'features' && <p className="adm-form-error" role="alert">{error}</p>}
    </AppSection>}

    {tab === 'notes' && <NotesTab detail={detail} role={role}/>}

    {tab === 'activity' && <div className="adm-grid-detail">
      <AppSection title="Admin activity" actions={<Link className="text-button" href={'/admin/audit?workspace=' + tenant.id}>Full log</Link>}>
        {detail.audit.length ? <ul className="adm-feed">{detail.audit.map(entry => <li key={entry.id}>
          <strong>{actionLabel(entry.action)}</strong><span>{entry.actorEmail}</span><time dateTime={entry.createdAt} title={formatDate(entry.createdAt, true)}>{relativeTime(entry.createdAt)}</time>
        </li>)}</ul> : <AppEmpty compact title="No admin activity">Changes made from the console appear here.</AppEmpty>}
      </AppSection>
      <div className="adm-stack">
        <AppSection title="Security events" description={detail.security.disabled_accounts ? detail.security.disabled_accounts + ' account(s) have login disabled.' : 'Sign-ins and inactivity sign-outs for this school.'}>
          {[...detail.security.recent_sign_ins, ...detail.security.expired_sessions].length ? <ul className="adm-feed">
            {[...detail.security.recent_sign_ins, ...detail.security.expired_sessions].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 14).map((event, index) =>
              <li key={index}><strong>{event.kind}</strong><span>{event.email}</span><time dateTime={event.at}>{relativeTime(event.at)}</time></li>)}
          </ul> : <AppEmpty compact title="No security events">Nothing recorded yet.</AppEmpty>}
        </AppSection>
        <AppSection title="Support tickets" actions={<Link className="text-button" href="/admin/support">All tickets</Link>}>
          {detail.tickets.length ? <InsetList label="Tickets">{detail.tickets.map(ticket => <InsetRow key={ticket.id} href={'/admin/support/' + ticket.id}
            title={'#' + ticket.number + ' ' + ticket.subject} detail={ticketStatusMeta[ticket.status].label + ', updated ' + relativeTime(ticket.updatedAt)}/>)}</InsetList>
            : <AppEmpty compact title="No tickets">No support conversations for this school.</AppEmpty>}
        </AppSection>
      </div>
    </div>}

    <ConfirmSheet open={sheet === 'suspend'} onClose={() => setSheet(null)} title={'Suspend ' + tenant.schoolName + '?'} tone="danger" confirmLabel="Suspend school"
      description="Everyone at this school sees a suspended screen until you reactivate it. No data is removed." busy={!!busy} error={error}
      onConfirm={form => void act('tenant.suspend', { reason: form.get('reason') }, 'School suspended')}>
      <Field label="Reason" hint="Shown in the audit log and to the school owner."><textarea name="reason" required minLength={3} maxLength={500} placeholder="For example, invoice AOS-2026-01004 is 30 days overdue."/></Field>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'reactivate'} onClose={() => setSheet(null)} title={'Reactivate ' + tenant.schoolName + '?'} confirmLabel="Reactivate"
      description={'The school returns to ' + (subscription?.previousStatus ? tenantStatusMeta[subscription.previousStatus as 'active'].label.toLowerCase() : 'active') + ' and everyone regains access immediately.'}
      busy={!!busy} error={error} onConfirm={() => void act('tenant.reactivate', {}, 'School reactivated')}/>
    <ConfirmSheet open={sheet === 'trial'} onClose={() => setSheet(null)} title="Extend trial" confirmLabel="Extend trial"
      description={tenant.trialEndsAt ? 'Currently ends ' + formatDate(tenant.trialEndsAt) + '.' : 'Starts a trial from today.'} busy={!!busy} error={error}
      onConfirm={form => void act('tenant.extend_trial', { days: Number(form.get('days')) }, 'Trial extended')}>
      <Field label="Extend by"><select name="days" defaultValue="14">{[7, 14, 30, 60, 90].map(days => <option key={days} value={days}>{days} days</option>)}</select></Field>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'plan'} onClose={() => setSheet(null)} title="Change plan" confirmLabel="Change plan"
      description="Limits and plan features apply on the next page load at the school." busy={!!busy} error={error}
      onConfirm={form => void act('tenant.change_plan', { plan_id: form.get('plan_id') }, 'Plan changed')}>
      <Field label="Plan"><select name="plan_id" defaultValue={tenant.planId ?? ''} required>
        <option value="" disabled>Choose a plan</option>
        {detail.plans.filter(item => item.active || item.id === tenant.planId).map(item => <option key={item.id} value={item.id}>{item.name}, {formatINR(item.priceMonthly)} a month</option>)}
      </select></Field>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'deletion'} onClose={() => setSheet(null)} title="Cancel and schedule deletion" tone="danger" confirmLabel="Schedule deletion"
      description="The school is cancelled now and locked. Its data is kept until the date below and can be restored until then." busy={!!busy} error={error}
      onConfirm={form => void act('tenant.schedule_deletion', { days: Number(form.get('days')), reason: form.get('reason') }, 'Deletion scheduled')}>
      <Field label="Delete after"><select name="days" defaultValue="30">{[7, 30, 60, 90].map(days => <option key={days} value={days}>{days} days</option>)}</select></Field>
      <Field label="Reason"><input name="reason" maxLength={200} placeholder="Owner asked to close the account"/></Field>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'cancel-deletion'} onClose={() => setSheet(null)} title="Cancel scheduled deletion" confirmLabel="Keep this school"
      description="The school is restored to its previous status and the deletion date is cleared." busy={!!busy} error={error}
      onConfirm={() => void act('tenant.cancel_deletion', {}, 'Deletion cancelled')}/>
    <ConfirmSheet open={sheet === 'invite'} onClose={() => setSheet(null)} title="Resend owner sign-in email" confirmLabel="Send email"
      description={'Sends a secure sign-in and password link to ' + tenant.ownerEmail + '.'} busy={!!busy} error={error}
      onConfirm={() => void act('tenant.resend_owner_invite', {}, 'Sign-in email sent')}/>
    <SubscriptionSheet open={sheet === 'subscription'} onClose={() => setSheet(null)} subscription={detail.subscription} plans={detail.plans}
      planId={tenant.planId} ownerEmail={tenant.ownerEmail} busy={!!busy} error={error}
      onSave={args => void act('subscription.upsert', args, 'Subscription saved')}/>
    <ConfirmSheet open={sheet === 'invoice'} onClose={() => setSheet(null)} title="Draft invoice" confirmLabel="Create draft"
      description={plan ? 'Starts from the ' + plan.name + ' plan price. You can edit lines before issuing.' : 'Assign a plan first, or add a custom line.'} busy={!!busy} error={error}
      onConfirm={async form => {
        const custom = String(form.get('description') ?? '').trim();
        const result = await run<{ id: string }>('invoice.create', {
          ...id, due_date: form.get('due_date'),
          line_items: custom ? [{ description: custom, quantity: 1, unit_amount: Number(form.get('amount') || 0) }] : [],
        }, { success: 'Draft invoice created', refresh: false });
        if (result?.id) router.push('/admin/invoices/' + result.id);
      }}>
      <Field label="Custom line" hint="Leave empty to bill the plan price."><input name="description" maxLength={200} placeholder="Onboarding and data migration"/></Field>
      <Field label="Amount (INR, before GST)"><input name="amount" type="number" min="0" step="0.01" inputMode="decimal"/></Field>
      <Field label="Due date"><input name="due_date" type="date" defaultValue={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}/></Field>
    </ConfirmSheet>
  </div>;
}

function NotesTab({ detail, role }: { detail: TenantDetail; role: AdminRole }) {
  const { run, busy, error } = useAdminAction();
  const [body, setBody] = useState('');
  return <AppSection title="Notes" description="Private to the AcademyOS team.">
    {adminCan(role, 'tenant.note_add') ? <form className="adm-composer" onSubmit={async event => {
      event.preventDefault();
      if (await run('tenant.note_add', { workspace_id: detail.tenant.id, body }, { success: 'Note added' })) setBody('');
    }}>
      <label className="app-sr-only" htmlFor="tenant-note">New note</label>
      <textarea id="tenant-note" value={body} onChange={event => setBody(event.target.value)} maxLength={4000} required placeholder="Add a note about this school"/>
      <div><button type="submit" className="button primary" disabled={!!busy || !body.trim()}>{busy ? 'Saving…' : 'Add note'}</button></div>
      {error && <p className="adm-form-error" role="alert">{error}</p>}
    </form> : <ReadOnlyNote/>}
    {detail.notes.length ? <ul className="adm-notes">{detail.notes.map(note => <li key={note.id}>
      <p>{note.body}</p>
      <footer><span>{note.authorEmail}</span><time dateTime={note.createdAt}>{formatDate(note.createdAt, true)}</time>
        {adminCan(role, 'tenant.note_delete') && <button type="button" className="icon-button" aria-label="Delete note" disabled={!!busy}
          onClick={() => void run('tenant.note_delete', { id: note.id }, { success: 'Note deleted' })}><Trash2 size={14}/></button>}</footer>
    </li>)}</ul> : <AppEmpty compact title="No notes yet">Context you add here stays with the school.</AppEmpty>}
  </AppSection>;
}
