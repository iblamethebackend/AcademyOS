import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { invoiceDetail } from '@/features/admin/server/data';
import { escapeDocumentText as esc, privatePrintDocument } from '@/server/documents/print-document';
import { formatDate, formatINR, paymentMethodLabels } from '@/features/admin/lib/format';

// Printable tax invoice (open, then Print or Save as PDF). Scriptless under a strict CSP.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  const { id } = await params;
  const detail = await invoiceDetail(guard.admin, id).catch(() => null);
  if (!detail) return adminReply({ error: 'That invoice was not found.' }, 404);
  const { invoice, payments, billTo, planName } = detail;
  const money = (value: number) => esc(formatINR(value, true));
  const status = invoice.overdue ? 'Overdue' : invoice.status === 'issued' ? 'Due' : invoice.status[0].toUpperCase() + invoice.status.slice(1);
  const rows = invoice.lineItems.map(line => `<tr><td>${esc(line.description)}</td><td class="n">${esc(String(line.quantity))}</td>
    <td class="n">${money(Number(line.unit_amount))}</td><td class="n">${money(Number(line.quantity) * Number(line.unit_amount))}</td></tr>`).join('');
  const paid = payments.map(p => `<tr><td>${esc(formatDate(p.paidOn))}</td><td>${esc(paymentMethodLabels[p.method] ?? p.method)}</td>
    <td>${esc(p.reference || '')}</td><td class="n">${money(p.amount)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(invoice.number)} · AcademyOS</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;background:#f5f5f7;color:#1d1d1f;font:14px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Inter,sans-serif}
.page{max-width:820px;margin:32px auto;padding:48px 56px;background:#fff;border-radius:14px;box-shadow:0 0 0 .5px rgb(0 0 0/8%),0 12px 40px rgb(0 0 0/8%)}
header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding-bottom:28px;border-bottom:1px solid #e8e8ed}
.brand{font-weight:700;font-size:18px;letter-spacing:-.02em}.brand small{display:block;color:#6e6e73;font-weight:400;font-size:12.5px;letter-spacing:0;margin-top:2px}
h1{margin:0;font-size:28px;letter-spacing:-.03em;text-align:right}.num{color:#6e6e73;text-align:right;font-variant-numeric:tabular-nums}
.status{display:inline-block;margin-top:8px;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#eeeefc;color:#4846c0}
.status.paid{background:#e9f6ec;color:#1d7334}.status.overdue{background:#fdecee;color:#b0001a}.status.void{background:#f2f2f4;color:#6e6e73}
.meta{display:grid;grid-template-columns:1.3fr 1fr;gap:28px;padding:24px 0}.meta h2{margin:0 0 6px;font-size:12px;color:#6e6e73;font-weight:600}
.meta p{margin:0}.dl{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;font-variant-numeric:tabular-nums}.dl dt{color:#6e6e73}.dl dd{margin:0;text-align:right}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th{text-align:left;font-size:12px;color:#6e6e73;font-weight:600;padding:8px 0;border-bottom:1px solid #e8e8ed}
td{padding:11px 0;border-bottom:1px solid #f0f0f3;vertical-align:top}.n{text-align:right;padding-left:16px;white-space:nowrap}th.n{text-align:right}
.totals{margin:18px 0 0 auto;width:min(320px,100%)}.totals div{display:flex;justify-content:space-between;padding:5px 0;font-variant-numeric:tabular-nums}
.totals .grand{border-top:1px solid #1d1d1f;margin-top:6px;padding-top:10px;font-weight:700;font-size:16px}
section{margin-top:28px}section h2{font-size:13px;margin:0 0 8px}.note{color:#6e6e73;font-size:12.5px;white-space:pre-wrap}
footer{margin-top:36px;padding-top:16px;border-top:1px solid #e8e8ed;color:#86868b;font-size:12px}
@media print{body{background:#fff}.page{margin:0;box-shadow:none;border-radius:0;padding:24px 8px}.hint{display:none}}
@media (max-width:640px){.page{margin:0;border-radius:0;padding:28px 20px}.meta{grid-template-columns:1fr}header{flex-direction:column}h1,.num{text-align:left}}
.hint{max-width:820px;margin:16px auto 0;color:#6e6e73;font-size:12.5px;text-align:center}
</style></head><body>
<p class="hint">Use your browser’s Print command to print or save this invoice as a PDF.</p>
<main class="page">
<header><div class="brand">AcademyOS<small>Tax invoice</small></div>
<div><h1>${esc(invoice.number)}</h1><div class="num">Issued ${esc(formatDate(invoice.issuedAt ?? invoice.createdAt))}</div>
<div style="text-align:right"><span class="status ${invoice.overdue ? 'overdue' : esc(invoice.status)}">${esc(status)}</span></div></div></header>
<div class="meta"><div><h2>Bill to</h2><p><strong>${esc(billTo.legalName || billTo.school)}</strong></p>
${billTo.legalName && billTo.legalName !== billTo.school ? `<p>${esc(billTo.school)}</p>` : ''}
<p>${esc(billTo.address)}</p><p>${esc(billTo.email)}</p>${billTo.phone ? `<p>${esc(billTo.phone)}</p>` : ''}</div>
<dl class="dl"><dt>Plan</dt><dd>${esc(planName || 'Custom')}</dd>
${invoice.periodStart ? `<dt>Service period</dt><dd>${esc(formatDate(invoice.periodStart))} to ${esc(formatDate(invoice.periodEnd))}</dd>` : ''}
<dt>Due date</dt><dd>${esc(formatDate(invoice.dueDate) || 'On receipt')}</dd><dt>Currency</dt><dd>INR</dd></dl></div>
<table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead><tbody>${rows}</tbody></table>
<div class="totals"><div><span>Subtotal</span><span>${money(invoice.subtotal)}</span></div>
${invoice.discountAmount ? `<div><span>Discount</span><span>−${money(invoice.discountAmount)}</span></div>` : ''}
<div><span>GST (${esc(String(invoice.gstRate))}%)</span><span>${money(invoice.gstAmount)}</span></div>
<div class="grand"><span>Total</span><span>${money(invoice.total)}</span></div>
${invoice.amountPaid ? `<div><span>Paid</span><span>${money(invoice.amountPaid)}</span></div><div><strong>Balance due</strong><strong>${money(Math.max(0, invoice.total - invoice.amountPaid))}</strong></div>` : ''}</div>
${payments.length ? `<section><h2>Payments received</h2><table><thead><tr><th>Date</th><th>Method</th><th>Reference</th><th class="n">Amount</th></tr></thead><tbody>${paid}</tbody></table></section>` : ''}
${invoice.notes ? `<section><h2>Notes</h2><p class="note">${esc(invoice.notes)}</p></section>` : ''}
<footer>GST is charged at ${esc(String(invoice.gstRate))}% on the amount after discount. Please quote ${esc(invoice.number)} with your payment.</footer>
</main></body></html>`;
  return privatePrintDocument(html);
}
