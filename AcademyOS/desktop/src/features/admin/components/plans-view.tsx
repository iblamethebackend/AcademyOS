'use client';

import { CreditCard } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty } from '@/components/ui/workspace-data';
import { adminCan } from '../lib/permissions';
import { formatCount, formatINR } from '../lib/format';
import type { AdminRole, FeatureFlag, Plan } from '../lib/types';
import { Badge, ConfirmSheet, Field, Sheet, useAdminAction } from './ui';

const limit = (value: number | null, unit: string) => value == null ? 'Unlimited ' + unit : formatCount(value) + ' ' + (value === 1 ? unit.replace(/s$/, '') : unit);

export function PlansView({ plans, flags, role, startCreating }: { plans: Plan[]; flags: FeatureFlag[]; role: AdminRole; startCreating: boolean }) {
  const editable = adminCan(role, 'plan.update');
  const [editing, setEditing] = useState<Plan | 'new' | null>(startCreating && adminCan(role, 'plan.create') ? 'new' : null);
  const [removing, setRemoving] = useState<Plan | null>(null);
  const { run, busy, error, setError } = useAdminAction();
  const open = (value: Plan | 'new' | null) => { setError(''); setEditing(value); };

  return <div className="adm-page">
    <WorkspaceHeader title="Plans" description="Prices in INR, limits the school app enforces, and the features each plan includes."
      actions={adminCan(role, 'plan.create') && <button type="button" className="button primary" onClick={() => open('new')}>New plan</button>}/>
    {plans.length ? <ul className="adm-plans">{plans.map(plan => <li key={plan.id} data-inactive={!plan.active || undefined}>
      <button type="button" className="adm-plan" onClick={() => editable && open(plan)} disabled={!editable} aria-label={'Edit ' + plan.name}>
        <header><h2>{plan.name}</h2>{plan.isDefault && <Badge tone="accent">Default</Badge>}{!plan.active && <Badge>Inactive</Badge>}</header>
        <p className="adm-plan-price"><strong>{formatINR(plan.priceMonthly)}</strong><span>a month</span></p>
        <p className="adm-plan-yearly">{formatINR(plan.priceYearly)} a year{plan.priceMonthly > 0 && plan.priceYearly > 0 && plan.priceYearly < plan.priceMonthly * 12
          ? ', saves ' + Math.round((1 - plan.priceYearly / (plan.priceMonthly * 12)) * 100) + '%' : ''}</p>
        {plan.description && <p className="adm-plan-desc">{plan.description}</p>}
        <ul className="adm-plan-limits">
          <li>{limit(plan.maxStudents, 'students')}</li><li>{limit(plan.maxStaff, 'staff seats')}</li>
          <li>{limit(plan.maxCampuses, 'campuses')}</li><li>{plan.storageGb == null ? 'Unlimited storage' : plan.storageGb + ' GB storage'}</li>
          <li>{plan.trialDays ? plan.trialDays + '-day trial' : 'No trial'}</li>
        </ul>
        <footer><span>{(count => count + (count === 1 ? ' feature' : ' features') + ' included')(Object.values(plan.features).filter(Boolean).length)}</span><span>{plan.tenants} {plan.tenants === 1 ? 'school' : 'schools'}</span></footer>
      </button>
    </li>)}</ul> : <AppEmpty icon={CreditCard} title="No plans yet" action={adminCan(role, 'plan.create') && <button type="button" className="button primary" onClick={() => open('new')}>New plan</button>}>
      Create a plan to start assigning schools and issuing invoices.</AppEmpty>}

    <Sheet open={editing !== null} onClose={() => open(null)} size="lg" title={editing === 'new' ? 'New plan' : 'Edit ' + (editing?.name ?? 'plan')}
      description="Limits apply when schools add students, staff and campuses." busy={!!busy} error={error}
      onSubmit={async event => {
        const form = new FormData(event.currentTarget);
        const value = (key: string) => String(form.get(key) ?? '').trim();
        const features = Object.fromEntries(flags.flatMap(flag => {
          const choice = value('flag:' + flag.key);
          return choice === '' ? [] : [[flag.key, choice === 'on']];
        }));
        const args = {
          ...(editing && editing !== 'new' ? { id: editing.id } : { code: value('code') }),
          name: value('name'), description: value('description'), price_monthly_inr: value('price_monthly') || '0', price_yearly_inr: value('price_yearly') || '0',
          max_students: value('max_students'), max_staff: value('max_staff'), max_campuses: value('max_campuses'), storage_gb: value('storage_gb'),
          trial_days: value('trial_days') || '0', active: form.get('active') === 'on', is_default: form.get('is_default') === 'on', sort_order: value('sort_order') || '0', features,
        };
        if (await run(editing === 'new' ? 'plan.create' : 'plan.update', args, { success: editing === 'new' ? 'Plan created' : 'Plan saved' })) open(null);
      }}
      footer={<>
        {editing && editing !== 'new' && adminCan(role, 'plan.delete') && <button type="button" className="button danger adm-foot-start" onClick={() => { setRemoving(editing); open(null); }}>Delete</button>}
        <button type="button" className="button" onClick={() => open(null)}>Cancel</button>
        <button type="submit" className="button primary" disabled={!!busy}>{busy ? 'Saving…' : editing === 'new' ? 'Create plan' : 'Save plan'}</button>
      </>}>
      {editing !== null && <PlanFields plan={editing === 'new' ? null : editing} flags={flags}/>}
    </Sheet>
    <ConfirmSheet open={!!removing} onClose={() => setRemoving(null)} title={'Delete ' + (removing?.name ?? 'plan') + '?'} tone="danger" confirmLabel="Delete plan"
      description="Plans with schools on them cannot be deleted. Mark them inactive instead." busy={!!busy} error={error}
      onConfirm={async () => { if (removing && await run('plan.delete', { id: removing.id }, { success: 'Plan deleted' })) setRemoving(null); }}/>
  </div>;
}

function PlanFields({ plan, flags }: { plan: Plan | null; flags: FeatureFlag[] }) {
  return <div className="adm-form-grid">
    <Field label="Name"><input name="name" required minLength={2} maxLength={60} defaultValue={plan?.name} placeholder="Growth"/></Field>
    <Field label="Code" hint={plan ? 'Codes cannot change.' : 'Lowercase, used in exports.'}>
      <input name="code" required={!plan} disabled={!!plan} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={40} defaultValue={plan?.code} placeholder="growth"/></Field>
    <Field label="Monthly price (INR)"><input name="price_monthly" type="number" min="0" step="1" required defaultValue={plan?.priceMonthly ?? ''}/></Field>
    <Field label="Yearly price (INR)"><input name="price_yearly" type="number" min="0" step="1" required defaultValue={plan?.priceYearly ?? ''}/></Field>
    <Field label="Students" hint="Empty means unlimited."><input name="max_students" type="number" min="0" defaultValue={plan?.maxStudents ?? ''}/></Field>
    <Field label="Staff seats" hint="Empty means unlimited."><input name="max_staff" type="number" min="0" defaultValue={plan?.maxStaff ?? ''}/></Field>
    <Field label="Campuses" hint="Empty means unlimited."><input name="max_campuses" type="number" min="0" defaultValue={plan?.maxCampuses ?? ''}/></Field>
    <Field label="Storage (GB)" hint="Empty means unlimited."><input name="storage_gb" type="number" min="0" defaultValue={plan?.storageGb ?? ''}/></Field>
    <Field label="Trial days"><input name="trial_days" type="number" min="0" max="365" defaultValue={plan?.trialDays ?? 14}/></Field>
    <Field label="Sort order"><input name="sort_order" type="number" defaultValue={plan?.sortOrder ?? 0}/></Field>
    <Field label="Description" wide><textarea name="description" maxLength={400} defaultValue={plan?.description}/></Field>
    <fieldset className="adm-checks" data-wide>
      <legend>Availability</legend>
      <label><input type="checkbox" name="active" defaultChecked={plan?.active ?? true}/>Offered to new schools</label>
      <label><input type="checkbox" name="is_default" defaultChecked={plan?.isDefault ?? false}/>Default trial plan for new schools</label>
    </fieldset>
    {flags.length > 0 && <fieldset className="adm-flag-matrix" data-wide>
      <legend>Included features</legend>
      {flags.map(flag => <label key={flag.key}><span><strong>{flag.name}</strong><small>Default {flag.defaultEnabled ? 'on' : 'off'}</small></span>
        <select name={'flag:' + flag.key} defaultValue={plan?.features[flag.key] === undefined ? '' : plan.features[flag.key] ? 'on' : 'off'}>
          <option value="">Use default</option><option value="on">On</option><option value="off">Off</option>
        </select></label>)}
    </fieldset>}
  </div>;
}
