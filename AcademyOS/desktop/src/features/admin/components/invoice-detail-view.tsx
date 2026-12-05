'use client';

import Link from 'next/link';
import { ChevronLeft, Plus, Printer, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppSection } from '@/components/ui/workspace-data';
import type { InvoiceDetail } from '../server/data';
import { adminCan } from '../lib/permissions';
import { formatDate, formatINR, invoiceStatusMeta, paymentMethodLabels } from '../lib/format';
import { paymentMethods, type AdminRole, type InvoiceLine } from '../lib/types';
import { Badge, ConfirmSheet, Field, Sheet, useAdminAction } from './ui';

export function InvoiceDetailView({ detail, role }: { detail: InvoiceDetail; role: AdminRole }) {
  const { invoice, payments, billTo, planName } = detail;
  const { run, busy, error, setError } = useAdminAction();
  const [sheet, setSheetState] = useState<null | 'edit' | 'issue' | 'pay' | 'void'>(null);
  const setSheet = (value: typeof sheet) => { setError(''); setSheetState(value); };
  const meta = invoiceStatusMeta[invoice.overdue ? 'overdue' : invoice.status];
  const balance = Math.max(0, invoice.total - invoice.amountPaid);
  const can = (action: string) => adminCan(role, action);
  const done = async (action: Parameters<typeof run>[0], args: Record<string, unknown>, success: string) => {
    if (await run(action, { id: invoice.id, ...args }, { success })) setSheet(null);
  };

  return <div className="adm-page">
    <Link href="/admin/invoices" className="adm-back"><ChevronLeft size={15}/>Invoices</Link>
    <header className="adm-entity-head">
      <div className="adm-entity-title">
        <h1 className="adm-mono-title">{invoice.number}</h1>
        <p><Badge tone={meta.tone}>{meta.label}</Badge><Link href={'/admin/tenants/' + invoice.workspaceId + '?tab=billing'}>{invoice.schoolName}</Link>
          <span>{formatINR(invoice.total, true)}</span></p>
      </div>
      <div className="app-page-actions">
        <a className="button" href={'/api/admin/invoices/' + invoice.id + '/print'} target="_blank" rel="noopener"><Printer size={15}/>Print</a>
        {invoice.status === 'draft' && can('invoice.update') && <button type="button" className="button" onClick={() => setSheet('edit')}>Edit</button>}
        {['draft', 'issued'].includes(invoice.status) && !invoice.amountPaid && can('invoice.void') && <button type="button" className="button danger" onClick={() => setSheet('void')}>Void</button>}
        {invoice.status === 'draft' && can('invoice.issue') && <button type="button" className="button primary" onClick={() => setSheet('issue')}>Issue invoice</button>}
        {invoice.status === 'issued' && can('invoice.record_payment') && <button type="button" className="button primary" onClick={() => setSheet('pay')}>Record payment</button>}
      </div>
    </header>

    <div className="adm-grid-invoice">
      <article className="adm-paper" aria-label="Invoice preview">
        <header>
          <div><strong className="adm-paper-brand">AcademyOS</strong><small>Tax invoice</small></div>
          <dl><div><dt>Issued</dt><dd>{formatDate(invoice.issuedAt) || 'Not issued'}</dd></div><div><dt>Due</dt><dd>{formatDate(invoice.dueDate) || 'On issue'}</dd></div></dl>
        </header>
        <section className="adm-paper-parties">
          <div><h2>Bill to</h2><p><strong>{billTo.legalName || billTo.school}</strong></p><p>{billTo.address}</p><p>{billTo.email}</p></div>
          <div><h2>Details</h2><p>{planName ? planName + ' plan' : 'Custom'}</p>
            {invoice.periodStart && <p>{formatDate(invoice.periodStart)} to {formatDate(invoice.periodEnd)}</p>}<p>INR</p></div>
        </section>
        <table className="adm-paper-lines">
          <thead><tr><th>Description</th><th data-align="end" data-optional>Qty</th><th data-align="end" data-optional>Rate</th><th data-align="end">Amount</th></tr></thead>
          <tbody>{invoice.lineItems.map((line, index) => <tr key={index}><td>{line.description}<small className="adm-paper-qty">{line.quantity} × {formatINR(line.unit_amount, true)}</small></td><td data-align="end" data-optional>{line.quantity}</td>
            <td data-align="end" data-optional>{formatINR(line.unit_amount, true)}</td><td data-align="end">{formatINR(line.quantity * line.unit_amount, true)}</td></tr>)}</tbody>
        </table>
        <dl className="adm-paper-totals">
          <div><dt>Subtotal</dt><dd>{formatINR(invoice.subtotal, true)}</dd></div>
          {invoice.discountAmount > 0 && <div><dt>Discount</dt><dd>−{formatINR(invoice.discountAmount, true)}</dd></div>}
          <div><dt>GST ({invoice.gstRate}%)</dt><dd>{formatINR(invoice.gstAmount, true)}</dd></div>
          <div data-total><dt>Total</dt><dd>{formatINR(invoice.total, true)}</dd></div>
          {invoice.amountPaid > 0 && <div><dt>Balance due</dt><dd>{formatINR(balance, true)}</dd></div>}
        </dl>
        {invoice.notes && <p className="adm-paper-notes">{invoice.notes}</p>}
      </article>
      <div className="adm-stack">
        <AppSection title="Payments" description={invoice.status === 'paid' ? 'Paid in full ' + formatDate(invoice.paidAt) + '.' : formatINR(balance, true) + ' outstanding.'}>
          {payments.length ? <ul className="adm-feed">{payments.map(payment => <li key={payment.id}>
            <strong>{formatINR(payment.amount, true)}</strong><span>{paymentMethodLabels[payment.method]}{payment.reference ? ', ' + payment.reference : ''}</span>
            <time dateTime={payment.paidOn}>{formatDate(payment.paidOn)}</time></li>)}</ul>
            : <p className="adm-muted">No payments recorded yet.</p>}
        </AppSection>
        <AppSection title="Timeline">
          <ul className="adm-timeline">
            <li>Drafted {formatDate(invoice.createdAt, true)}</li>
            {invoice.issuedAt && <li>Issued {formatDate(invoice.issuedAt, true)}</li>}
            {invoice.paidAt && <li>Paid {formatDate(invoice.paidAt, true)}</li>}
            {invoice.voidedAt && <li>Voided {formatDate(invoice.voidedAt, true)}</li>}
          </ul>
        </AppSection>
      </div>
    </div>

    <ConfirmSheet open={sheet === 'issue'} onClose={() => setSheet(null)} title={'Issue ' + invoice.number + '?'} confirmLabel="Issue invoice"
      description="Issued invoices can no longer be edited. Void and redraft to change them." busy={!!busy} error={error}
      onConfirm={form => void done('invoice.issue', { due_date: form.get('due_date') }, 'Invoice issued')}>
      <Field label="Due date"><input name="due_date" type="date" required defaultValue={invoice.dueDate ?? new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}/></Field>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'pay'} onClose={() => setSheet(null)} title="Record payment" confirmLabel="Record payment"
      description={formatINR(balance, true) + ' is outstanding. The invoice is marked paid once the balance reaches zero.'} busy={!!busy} error={error}
      onConfirm={form => void done('invoice.record_payment', { amount: form.get('amount'), method: form.get('method'), reference: form.get('reference'), paid_on: form.get('paid_on') }, 'Payment recorded')}>
      <div className="adm-form-grid">
        <Field label="Amount (INR)"><input name="amount" type="number" min="0.01" step="0.01" max={balance} required defaultValue={balance.toFixed(2)}/></Field>
        <Field label="Paid on"><input name="paid_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)}/></Field>
        <Field label="Method"><select name="method" defaultValue="bank_transfer">{paymentMethods.map(method => <option key={method} value={method}>{paymentMethodLabels[method]}</option>)}</select></Field>
        <Field label="Reference"><input name="reference" maxLength={120} placeholder="UTR or cheque number"/></Field>
      </div>
    </ConfirmSheet>
    <ConfirmSheet open={sheet === 'void'} onClose={() => setSheet(null)} title={'Void ' + invoice.number + '?'} tone="danger" confirmLabel="Void invoice"
      description="The number stays reserved and the invoice no longer counts as outstanding." busy={!!busy} error={error}
      onConfirm={form => void done('invoice.void', { reason: form.get('reason') }, 'Invoice voided')}>
      <Field label="Reason"><input name="reason" maxLength={200} placeholder="Raised against the wrong plan"/></Field>
    </ConfirmSheet>
    {sheet === 'edit' && <EditInvoice invoice={invoice} busy={!!busy} error={error} onClose={() => setSheet(null)}
      onSave={args => void done('invoice.update', args, 'Invoice saved')}/>}
  </div>;
}

function EditInvoice({ invoice, busy, error, onClose, onSave }: {
  invoice: InvoiceDetail['invoice']; busy: boolean; error: string; onClose: () => void; onSave: (args: Record<string, unknown>) => void;
}) {
  const [lines, setLines] = useState<InvoiceLine[]>(invoice.lineItems.length ? invoice.lineItems : [{ description: '', quantity: 1, unit_amount: 0 }]);
  const discount = invoice.subtotal ? Math.round(invoice.discountAmount / invoice.subtotal * 10000) / 100 : 0;
  const update = (index: number, patch: Partial<InvoiceLine>) => setLines(list => list.map((line, i) => i === index ? { ...line, ...patch } : line));
  return <Sheet open onClose={onClose} size="lg" title={'Edit ' + invoice.number} description="Totals are recalculated on save." busy={busy} error={error}
    onSubmit={event => {
      const form = new FormData(event.currentTarget);
      onSave({ line_items: lines.map(line => ({ ...line, quantity: Number(line.quantity), unit_amount: Number(line.unit_amount) })),
        discount_percent: form.get('discount'), gst_rate: form.get('gst'), due_date: form.get('due_date'),
        period_start: form.get('period_start'), period_end: form.get('period_end'), notes: form.get('notes') });
    }}
    footer={<><button type="button" className="button" onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save invoice'}</button></>}>
    <fieldset className="adm-lines">
      <legend>Lines</legend>
      {lines.map((line, index) => <div key={index} className="adm-line">
        <label className="field"><span>Description</span><input required maxLength={200} value={line.description} onChange={event => update(index, { description: event.target.value })}/></label>
        <label className="field"><span>Qty</span><input type="number" min="0.01" step="0.01" required value={line.quantity} onChange={event => update(index, { quantity: Number(event.target.value) })}/></label>
        <label className="field"><span>Rate</span><input type="number" min="0" step="0.01" required value={line.unit_amount} onChange={event => update(index, { unit_amount: Number(event.target.value) })}/></label>
        <button type="button" className="icon-button" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(list => list.filter((_, i) => i !== index))}><Trash2 size={15}/></button>
      </div>)}
      <button type="button" className="text-button" onClick={() => setLines(list => [...list, { description: '', quantity: 1, unit_amount: 0 }])}><Plus size={14}/>Add line</button>
    </fieldset>
    <div className="adm-form-grid">
      <Field label="Discount (%)"><input name="discount" type="number" min="0" max="100" step="0.5" defaultValue={discount}/></Field>
      <Field label="GST rate (%)"><input name="gst" type="number" min="0" max="40" step="0.5" defaultValue={invoice.gstRate}/></Field>
      <Field label="Service from"><input name="period_start" type="date" defaultValue={invoice.periodStart ?? ''}/></Field>
      <Field label="Service to"><input name="period_end" type="date" defaultValue={invoice.periodEnd ?? ''}/></Field>
      <Field label="Due date"><input name="due_date" type="date" defaultValue={invoice.dueDate ?? ''}/></Field>
      <Field label="Notes" wide><textarea name="notes" maxLength={2000} defaultValue={invoice.notes}/></Field>
    </div>
  </Sheet>;
}
