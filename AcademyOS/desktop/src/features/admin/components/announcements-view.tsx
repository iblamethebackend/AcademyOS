'use client';

import { Megaphone } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty } from '@/components/ui/workspace-data';
import { TenantAnnouncementBanner } from '@/features/admin/components/tenant-banner';
import { adminCan } from '../lib/permissions';
import { formatDate, severityMeta } from '../lib/format';
import { announcementSeverities, type AdminRole, type Announcement } from '../lib/types';
import { Badge, ConfirmSheet, Field, ReadOnlyNote, Sheet, useAdminAction } from './ui';

type Option = { id: string; name: string };

function phase(item: Announcement, now = Date.now()) {
  if (!item.active) return { label: 'Paused', tone: 'neutral' as const };
  if (new Date(item.startsAt).getTime() > now) return { label: 'Scheduled', tone: 'info' as const };
  if (item.endsAt && new Date(item.endsAt).getTime() <= now) return { label: 'Ended', tone: 'neutral' as const };
  return { label: 'Live', tone: 'good' as const };
}
const local = (value: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function AnnouncementsView({ announcements, plans, tenants, role, startCreating }: {
  announcements: Announcement[]; plans: Option[]; tenants: Option[]; role: AdminRole; startCreating: boolean;
}) {
  const editable = adminCan(role, 'announcement.update');
  const [editing, setEditingState] = useState<Announcement | 'new' | null>(startCreating && adminCan(role, 'announcement.create') ? 'new' : null);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const { run, busy, error, setError } = useAdminAction();
  const setEditing = (value: Announcement | 'new' | null) => { setError(''); setEditingState(value); };
  const audience = (item: Announcement) => item.audience === 'all' ? 'Every school'
    : item.audience === 'plan' ? plans.filter(plan => item.planIds.includes(plan.id)).map(plan => plan.name).join(', ') + ' plan'
    : item.workspaceIds.length === 1 ? tenants.find(tenant => tenant.id === item.workspaceIds[0])?.name ?? '1 school' : item.workspaceIds.length + ' schools';

  return <div className="adm-page">
    <WorkspaceHeader title="Announcements" description="Banners inside school workspaces for owners, staff, teachers, directors and families."
      actions={adminCan(role, 'announcement.create') && <button type="button" className="button primary" onClick={() => setEditing('new')}>New announcement</button>}/>
    {!editable && <ReadOnlyNote/>}
    {announcements.length ? <ul className="adm-announcements">{announcements.map(item => {
      const state = phase(item);
      return <li key={item.id}>
        <div className="adm-announcement-meta">
          <Badge tone={state.tone}>{state.label}</Badge><span>{audience(item)}</span>
          <span>{formatDate(item.startsAt, true)}{item.endsAt ? ' to ' + formatDate(item.endsAt, true) : ', no end date'}</span>
          {editable && <button type="button" className="text-button" onClick={() => setEditing(item)}>Edit</button>}
        </div>
        <TenantAnnouncementBanner preview item={{ id: item.id, title: item.title, body: item.body, severity: item.severity, dismissible: item.dismissible, startsAt: item.startsAt }}/>
      </li>;
    })}</ul> : <AppEmpty icon={Megaphone} title="No announcements" action={adminCan(role, 'announcement.create') && <button type="button" className="button primary" onClick={() => setEditing('new')}>New announcement</button>}>
      Use announcements for maintenance windows, new features and billing notices.</AppEmpty>}

    <Sheet open={editing !== null} onClose={() => setEditing(null)} size="lg" title={editing === 'new' ? 'New announcement' : 'Edit announcement'}
      description="Schools see it the next time a page loads." busy={!!busy} error={error}
      onSubmit={async event => {
        const form = new FormData(event.currentTarget);
        const iso = (key: string) => { const value = String(form.get(key) ?? ''); return value ? new Date(value).toISOString() : ''; };
        const args = {
          ...(editing && editing !== 'new' ? { id: editing.id } : {}),
          title: form.get('title'), body: form.get('body'), severity: form.get('severity'), audience: form.get('audience'),
          plan_ids: form.getAll('plan_ids'), workspace_ids: form.getAll('workspace_ids'), starts_at: iso('starts_at'), ends_at: iso('ends_at'),
          dismissible: form.get('dismissible') === 'on', active: form.get('active') === 'on',
        };
        if (await run(editing === 'new' ? 'announcement.create' : 'announcement.update', args, { success: editing === 'new' ? 'Announcement published' : 'Announcement saved' })) setEditing(null);
      }}
      footer={<>
        {editing && editing !== 'new' && adminCan(role, 'announcement.delete') && <button type="button" className="button danger adm-foot-start" onClick={() => { setRemoving(editing); setEditing(null); }}>Delete</button>}
        <button type="button" className="button" onClick={() => setEditing(null)}>Cancel</button>
        <button type="submit" className="button primary" disabled={!!busy}>{busy ? 'Saving…' : editing === 'new' ? 'Publish' : 'Save'}</button>
      </>}>
      {editing !== null && <AnnouncementFields item={editing === 'new' ? null : editing} plans={plans} tenants={tenants}/>}
    </Sheet>
    <ConfirmSheet open={!!removing} onClose={() => setRemoving(null)} title="Delete this announcement?" tone="danger" confirmLabel="Delete"
      description="It disappears from every school immediately." busy={!!busy} error={error}
      onConfirm={async () => { if (removing && await run('announcement.delete', { id: removing.id }, { success: 'Announcement deleted' })) setRemoving(null); }}/>
  </div>;
}

function AnnouncementFields({ item, plans, tenants }: { item: Announcement | null; plans: Option[]; tenants: Option[] }) {
  const [audience, setAudience] = useState(item?.audience ?? 'all');
  return <div className="adm-form-grid">
    <Field label="Title" wide><input name="title" required minLength={3} maxLength={120} defaultValue={item?.title} placeholder="Scheduled maintenance on Sunday, 6 to 7 am"/></Field>
    <Field label="Message" wide hint="One or two sentences."><textarea name="body" maxLength={600} defaultValue={item?.body}/></Field>
    <Field label="Severity"><select name="severity" defaultValue={item?.severity ?? 'info'}>{announcementSeverities.map(value => <option key={value} value={value}>{severityMeta[value].label}</option>)}</select></Field>
    <Field label="Audience"><select name="audience" value={audience} onChange={event => setAudience(event.target.value as Announcement['audience'])}>
      <option value="all">Every school</option><option value="plan">Schools on a plan</option><option value="tenants">Specific schools</option></select></Field>
    {audience === 'plan' && <fieldset className="adm-checks" data-wide><legend>Plans</legend>
      {plans.map(plan => <label key={plan.id}><input type="checkbox" name="plan_ids" value={plan.id} defaultChecked={item?.planIds.includes(plan.id)}/>{plan.name}</label>)}</fieldset>}
    {audience === 'tenants' && <fieldset className="adm-checks adm-checks-scroll" data-wide><legend>Schools</legend>
      {tenants.map(tenant => <label key={tenant.id}><input type="checkbox" name="workspace_ids" value={tenant.id} defaultChecked={item?.workspaceIds.includes(tenant.id)}/>{tenant.name}</label>)}</fieldset>}
    <Field label="Starts"><input name="starts_at" type="datetime-local" defaultValue={local(item?.startsAt ?? new Date().toISOString())}/></Field>
    <Field label="Ends" hint="Optional."><input name="ends_at" type="datetime-local" defaultValue={local(item?.endsAt ?? null)}/></Field>
    <fieldset className="adm-checks" data-wide><legend>Behaviour</legend>
      <label><input type="checkbox" name="dismissible" defaultChecked={item?.dismissible ?? true}/>People can dismiss it</label>
      <label><input type="checkbox" name="active" defaultChecked={item?.active ?? true}/>Active</label>
    </fieldset>
  </div>;
}
