'use client';

import { tenantStatusMeta } from '../lib/format';
import { subscriptionStatuses, type Plan, type Subscription } from '../lib/types';
import { Field, Sheet } from './ui';

/** Manual billing editor for one school's subscription. */
export function SubscriptionSheet({ open, onClose, subscription: sub, plans, planId, ownerEmail, busy, error, onSave, title = 'Edit subscription' }: {
  open: boolean; onClose: () => void; subscription: Subscription | null; plans: Plan[]; planId: string | null; ownerEmail: string;
  busy: boolean; error: string; onSave: (args: Record<string, unknown>) => void; title?: string;
}) {
  return <Sheet open={open} onClose={onClose} title={title} description="Manual billing. Changes are recorded in the audit log." busy={busy} error={error}
    onSubmit={event => {
      const form = new FormData(event.currentTarget);
      const value = (key: string) => String(form.get(key) ?? '');
      onSave({
        plan_id: value('plan_id'), status: value('status'), billing_cycle: value('billing_cycle'), seats: value('seats'),
        discount_percent: value('discount_percent') || '0', current_period_start: value('current_period_start'), current_period_end: value('current_period_end'),
        trial_ends_at: value('trial_ends_at') ? value('trial_ends_at') + 'T23:59:59+05:30' : '', billing_email: value('billing_email'), notes: value('notes'),
      });
    }}
    footer={<><button type="button" className="button" onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save subscription'}</button></>}>
    <div className="adm-form-grid">
      <Field label="Plan"><select name="plan_id" defaultValue={sub?.planId ?? planId ?? ''} required>
        <option value="" disabled>Choose a plan</option>
        {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}{plan.active ? '' : ' (inactive)'}</option>)}
      </select></Field>
      <Field label="Status"><select name="status" defaultValue={sub?.status ?? 'trialing'}>
        {subscriptionStatuses.map(status => <option key={status} value={status}>{tenantStatusMeta[status].label}</option>)}
      </select></Field>
      <Field label="Billing cycle"><select name="billing_cycle" defaultValue={sub?.billingCycle ?? 'monthly'}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Field>
      <Field label="Seats" hint="Overrides the plan's staff limit."><input name="seats" type="number" min="0" defaultValue={sub?.seats ?? ''}/></Field>
      <Field label="Discount (%)"><input name="discount_percent" type="number" min="0" max="100" step="0.5" defaultValue={sub?.discountPercent ?? 0}/></Field>
      <Field label="Trial ends"><input name="trial_ends_at" type="date" defaultValue={sub?.trialEndsAt?.slice(0, 10) ?? ''}/></Field>
      <Field label="Period starts"><input name="current_period_start" type="date" defaultValue={sub?.currentPeriodStart ?? ''}/></Field>
      <Field label="Period ends"><input name="current_period_end" type="date" defaultValue={sub?.currentPeriodEnd ?? ''}/></Field>
      <Field label="Billing email" wide><input name="billing_email" type="email" defaultValue={sub?.billingEmail ?? ''} placeholder={ownerEmail}/></Field>
      <Field label="Internal notes" wide><textarea name="notes" maxLength={2000} defaultValue={sub?.notes ?? ''}/></Field>
    </div>
  </Sheet>;
}
