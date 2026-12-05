'use client';

import Link from 'next/link';
import { Coins } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, SummaryStrip } from '@/components/ui/workspace-data';
import { adminCan } from '../lib/permissions';
import { daysUntil, formatCount, formatDate, formatINR, formatINRCompact, tenantStatusMeta } from '../lib/format';
import type { AdminRole, Plan, Subscription, TenantRow } from '../lib/types';
import { SubscriptionSheet } from './subscription-sheet';
import { Badge, DataTable, Monogram, useAdminAction } from './ui';

type Row = { tenant: TenantRow; subscription: Subscription | null };

export function SubscriptionsView({ rows, plans, role }: { rows: Row[]; plans: Plan[]; role: AdminRole }) {
  const [editing, setEditing] = useState<Row | null>(null);
  const { run, busy, error, setError } = useAdminAction();
  const mrr = rows.reduce((sum, row) => sum + row.tenant.monthlyValue, 0);
  const trials = rows.filter(row => row.tenant.status === 'trialing');
  const endingSoon = trials.filter(row => { const days = daysUntil(row.tenant.trialEndsAt); return days !== null && days >= 0 && days <= 7; }).length;
  const renewals = rows.filter(row => { const days = daysUntil(row.subscription?.currentPeriodEnd); return days !== null && days >= 0 && days <= 30; }).length;
  const editable = adminCan(role, 'subscription.upsert');

  return <div className="adm-page">
    <WorkspaceHeader title="Subscriptions" description="Plan assignment, status, periods and discounts for every school. Billing is manual."/>
    <SummaryStrip label="Subscriptions" entries={[
      { label: 'Monthly recurring', value: formatINRCompact(mrr), note: formatINRCompact(mrr * 12) + ' a year' },
      { label: 'Paying', value: formatCount(rows.filter(row => ['active', 'past_due'].includes(row.tenant.status)).length) },
      { label: 'Trials', value: formatCount(trials.length), note: endingSoon + ' ending this week', tone: endingSoon ? 'warning' : undefined },
      { label: 'Past due', value: formatCount(rows.filter(row => row.tenant.status === 'past_due').length), tone: rows.some(row => row.tenant.status === 'past_due') ? 'warning' : undefined },
      { label: 'Renewing in 30 days', value: formatCount(renewals) },
    ]}/>
    <DataTable<Row> label="Subscriptions" rows={rows} rowKey={row => row.tenant.id}
      search={row => [row.tenant.schoolName, row.tenant.ownerEmail, row.tenant.planName ?? ''].join(' ')} searchLabel="Search schools"
      defaultSort={{ key: 'value', dir: 'desc' }}
      filters={[
        { id: 'status', label: 'Any status', options: Object.entries(tenantStatusMeta).map(([value, meta]) => ({ value, label: meta.label })), test: (row, value) => row.tenant.status === value },
        { id: 'plan', label: 'Any plan', options: plans.map(plan => ({ value: plan.id, label: plan.name })), test: (row, value) => row.tenant.planId === value },
      ]}
      columns={[
        { key: 'school', label: 'School', sort: row => row.tenant.schoolName.toLowerCase(), render: row => <Link className="adm-cell-school" href={'/admin/tenants/' + row.tenant.id + '?tab=billing'}>
          <Monogram name={row.tenant.schoolName}/><span><strong>{row.tenant.schoolName}</strong><small>{row.subscription?.billingEmail || row.tenant.ownerEmail}</small></span></Link> },
        { key: 'plan', label: 'Plan', sort: row => row.tenant.planName ?? '', render: row => row.tenant.planName ?? <span className="adm-muted">None</span> },
        { key: 'status', label: 'Status', sort: row => row.tenant.status, render: row => <Badge tone={tenantStatusMeta[row.tenant.status].tone}>{tenantStatusMeta[row.tenant.status].label}</Badge> },
        { key: 'cycle', label: 'Cycle', render: row => row.subscription ? (row.subscription.billingCycle === 'yearly' ? 'Yearly' : 'Monthly') : '-' },
        { key: 'value', label: 'Monthly value', align: 'end', sort: row => row.tenant.monthlyValue, render: row => formatINR(row.tenant.monthlyValue) },
        { key: 'discount', label: 'Discount', align: 'end', sort: row => row.subscription?.discountPercent ?? 0, render: row => row.subscription?.discountPercent ? row.subscription.discountPercent + '%' : '-' },
        { key: 'period', label: 'Renews or trial ends', sort: row => row.subscription?.currentPeriodEnd ?? row.subscription?.trialEndsAt ?? '',
          render: row => row.tenant.status === 'trialing' ? (row.tenant.trialEndsAt ? 'Trial, ' + formatDate(row.tenant.trialEndsAt) : 'Trial') : formatDate(row.subscription?.currentPeriodEnd) || '-' },
        { key: 'edit', label: '', align: 'end', render: row => editable ? <button type="button" className="text-button" onClick={() => { setError(''); setEditing(row); }}>
          {row.subscription ? 'Edit' : 'Assign plan'}</button> : null },
      ]}
      empty={<AppEmpty icon={Coins} title="No schools yet">Subscriptions appear once schools register.</AppEmpty>}/>
    <SubscriptionSheet open={!!editing} onClose={() => setEditing(null)} title={editing ? editing.tenant.schoolName : 'Subscription'}
      subscription={editing?.subscription ?? null} plans={plans} planId={editing?.tenant.planId ?? null} ownerEmail={editing?.tenant.ownerEmail ?? ''}
      busy={!!busy} error={error}
      onSave={async args => { if (editing && await run('subscription.upsert', { ...args, workspace_id: editing.tenant.id }, { success: 'Subscription saved' })) setEditing(null); }}/>
  </div>;
}
