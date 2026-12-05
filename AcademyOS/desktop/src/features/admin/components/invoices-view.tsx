'use client';

import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, SummaryStrip } from '@/components/ui/workspace-data';
import { adminCan } from '../lib/permissions';
import { formatCount, formatDate, formatINR, formatINRCompact, invoiceStatusMeta } from '../lib/format';
import type { AdminRole, Invoice } from '../lib/types';
import { Badge, ConfirmSheet, DataTable, Field, useAdminAction } from './ui';

export function InvoicesView({ invoices, tenants, role, initialStatus, startCreating, initialSchool }: {
  invoices: Invoice[]; tenants: { id: string; name: string; planName: string | null }[]; role: AdminRole;
  initialStatus: string; startCreating: boolean; initialSchool: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(startCreating && adminCan(role, 'invoice.create'));
  const { run, busy, error, setError } = useAdminAction();
  const month = new Date().toISOString().slice(0, 7);
  const outstanding = invoices.filter(row => row.status === 'issued');
  const overdue = outstanding.filter(row => row.overdue);
  const balance = (rows: Invoice[]) => rows.reduce((sum, row) => sum + row.total - row.amountPaid, 0);

  return <div className="adm-page">
    <WorkspaceHeader title="Invoices" description="Manual GST invoices. Draft, issue, then record payments as they arrive."
      actions={adminCan(role, 'invoice.create') && <button type="button" className="button primary" onClick={() => { setError(''); setCreating(true); }}>Draft invoice</button>}/>
    <SummaryStrip label="Invoices" entries={[
      { label: 'Outstanding', value: formatINRCompact(balance(outstanding)), note: outstanding.length + ' issued' },
      { label: 'Overdue', value: formatINRCompact(balance(overdue)), note: overdue.length + ' invoices', tone: overdue.length ? 'critical' : undefined },
      { label: 'Paid this month', value: formatINRCompact(invoices.filter(row => row.status === 'paid' && row.paidAt?.slice(0, 7) === month).reduce((sum, row) => sum + row.total, 0)) },
      { label: 'Drafts', value: formatCount(invoices.filter(row => row.status === 'draft').length) },
    ]}/>
    <DataTable<Invoice> label="Invoices" rows={invoices} rowKey={row => row.id} rowHref={row => '/admin/invoices/' + row.id}
      search={row => [row.number, row.schoolName].join(' ')} searchLabel="Search number or school"
      initialFilters={{ status: initialStatus }} defaultSort={{ key: 'created', dir: 'desc' }}
      filters={[{ id: 'status', label: 'Any status', options: (['draft', 'issued', 'overdue', 'paid', 'void'] as const).map(value => ({ value, label: invoiceStatusMeta[value].label })),
        test: (row, value) => value === 'overdue' ? row.overdue : value === 'issued' ? row.status === 'issued' && !row.overdue : row.status === value }]}
      columns={[
        { key: 'number', label: 'Invoice', primary: true, sort: row => row.number, render: row => <span className="adm-cell-person"><strong className="adm-mono">{row.number}</strong><small>{row.schoolName}</small></span> },
        { key: 'status', label: 'Status', sort: row => row.overdue ? 'overdue' : row.status, render: row => { const meta = invoiceStatusMeta[row.overdue ? 'overdue' : row.status]; return <Badge tone={meta.tone}>{meta.label}</Badge>; } },
        { key: 'total', label: 'Total', align: 'end', sort: row => row.total, render: row => formatINR(row.total) },
        { key: 'balance', label: 'Balance', align: 'end', sort: row => row.status === 'issued' ? row.total - row.amountPaid : 0, render: row => row.status === 'issued' ? formatINR(row.total - row.amountPaid) : '-' },
        { key: 'due', label: 'Due', sort: row => row.dueDate ?? '', render: row => formatDate(row.dueDate) || '-' },
        { key: 'created', label: 'Created', sort: row => row.createdAt, render: row => formatDate(row.createdAt) },
      ]}
      empty={<AppEmpty icon={FileText} title="No invoices yet">Draft an invoice from a school's billing tab or here.</AppEmpty>}/>
    <ConfirmSheet open={creating} onClose={() => setCreating(false)} title="Draft invoice" confirmLabel="Create draft"
      description="Bills the school's current plan price unless you add a custom line. GST is added at 18%." busy={!!busy} error={error}
      onConfirm={async form => {
        const custom = String(form.get('description') ?? '').trim();
        const result = await run<{ id: string }>('invoice.create', {
          workspace_id: form.get('workspace_id'), due_date: form.get('due_date'),
          line_items: custom ? [{ description: custom, quantity: Number(form.get('quantity') || 1), unit_amount: Number(form.get('amount') || 0) }] : [],
        }, { success: 'Draft invoice created', refresh: false });
        if (result?.id) router.push('/admin/invoices/' + result.id);
      }}>
      <Field label="School"><select name="workspace_id" required defaultValue={initialSchool}>
        <option value="" disabled>Choose a school</option>
        {tenants.map(tenant => <option key={tenant.id} value={tenant.id}>{tenant.name}{tenant.planName ? ', ' + tenant.planName : ''}</option>)}
      </select></Field>
      <Field label="Custom line" hint="Leave empty to bill the plan price."><input name="description" maxLength={200} placeholder="Additional campus setup"/></Field>
      <div className="adm-form-grid">
        <Field label="Quantity"><input name="quantity" type="number" min="1" step="1" defaultValue={1}/></Field>
        <Field label="Rate (INR)"><input name="amount" type="number" min="0" step="0.01" inputMode="decimal"/></Field>
      </div>
      <Field label="Due date"><input name="due_date" type="date" defaultValue={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}/></Field>
    </ConfirmSheet>
  </div>;
}
