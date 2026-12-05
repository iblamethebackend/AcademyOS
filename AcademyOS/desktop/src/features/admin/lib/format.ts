import type { AnnouncementSeverity, InvoiceStatus, TenantStatus, TicketPriority, TicketStatus } from './types';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = new Intl.NumberFormat('en-IN');

export function formatINR(value: number | null | undefined, exact = false) {
  return (exact ? inrExact : inr).format(Number(value ?? 0));
}
/** Compact rupees for KPI cells: ₹4.2L, ₹1.3Cr. */
export function formatINRCompact(value: number) {
  const v = Math.abs(value);
  if (v >= 1e7) return '₹' + (value / 1e7).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'Cr';
  if (v >= 1e5) return '₹' + (value / 1e5).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '') + 'L';
  if (v >= 1e3) return '₹' + (value / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return inr.format(value);
}
export function formatCount(value: number | null | undefined) { return count.format(Number(value ?? 0)); }

export function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? value + 'T00:00:00' : value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function relativeTime(value: string | null | undefined, now = Date.now()) {
  if (!value) return 'Never';
  const diff = now - new Date(value).getTime();
  if (Number.isNaN(diff)) return '';
  const future = diff < 0, abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000), hours = Math.round(abs / 3600000), days = Math.round(abs / 86400000);
  const text = minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min' : hours < 24 ? hours + ' h' : days < 45 ? days + (days === 1 ? ' day' : ' days') : formatDate(value);
  if (text === 'just now' || /\d{4}/.test(text)) return text;
  return future ? 'in ' + text : text + ' ago';
}

export function daysUntil(value: string | null | undefined, now = Date.now()) {
  if (!value) return null;
  return Math.ceil((new Date(value).getTime() - now) / 86400000);
}

export type Tone = 'neutral' | 'accent' | 'good' | 'warning' | 'critical' | 'info';

export const tenantStatusMeta: Record<TenantStatus, { label: string; tone: Tone }> = {
  trialing: { label: 'Trial', tone: 'info' },
  active: { label: 'Active', tone: 'good' },
  past_due: { label: 'Past due', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'critical' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  none: { label: 'No plan', tone: 'neutral' },
};
export const invoiceStatusMeta: Record<InvoiceStatus | 'overdue', { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  issued: { label: 'Issued', tone: 'info' },
  overdue: { label: 'Overdue', tone: 'critical' },
  paid: { label: 'Paid', tone: 'good' },
  void: { label: 'Void', tone: 'neutral' },
};
export const ticketStatusMeta: Record<TicketStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'info' },
  pending: { label: 'Waiting', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'good' },
  closed: { label: 'Closed', tone: 'neutral' },
};
export const priorityMeta: Record<TicketPriority, { label: string; tone: Tone }> = {
  low: { label: 'Low', tone: 'neutral' },
  normal: { label: 'Normal', tone: 'neutral' },
  high: { label: 'High', tone: 'warning' },
  urgent: { label: 'Urgent', tone: 'critical' },
};
export const severityMeta: Record<AnnouncementSeverity, { label: string; tone: Tone }> = {
  info: { label: 'Info', tone: 'info' },
  success: { label: 'Success', tone: 'good' },
  warning: { label: 'Warning', tone: 'warning' },
  critical: { label: 'Critical', tone: 'critical' },
};

export const paymentMethodLabels: Record<string, string> = {
  bank_transfer: 'Bank transfer', upi: 'UPI', card: 'Card', cheque: 'Cheque', cash: 'Cash', other: 'Other',
};

/** Human label for an audit action key such as `tenant.extend_trial`. */
export function actionLabel(action: string) {
  const labels: Record<string, string> = {
    'plan.create': 'Created plan', 'plan.update': 'Updated plan', 'plan.delete': 'Deleted plan',
    'subscription.upsert': 'Updated subscription', 'tenant.change_plan': 'Changed plan', 'tenant.extend_trial': 'Extended trial',
    'tenant.suspend': 'Suspended school', 'tenant.reactivate': 'Reactivated school', 'tenant.schedule_deletion': 'Scheduled deletion',
    'tenant.cancel_deletion': 'Cancelled deletion', 'tenant.note_add': 'Added note', 'tenant.note_delete': 'Deleted note',
    'tenant.flag_set': 'Changed feature override', 'tenant.export': 'Exported school data', 'tenant.resend_owner_invite': 'Resent owner invite',
    'invoice.create': 'Drafted invoice', 'invoice.update': 'Edited invoice', 'invoice.issue': 'Issued invoice', 'invoice.void': 'Voided invoice',
    'invoice.record_payment': 'Recorded payment', 'flag.create': 'Created flag', 'flag.update': 'Updated flag', 'flag.delete': 'Deleted flag',
    'announcement.create': 'Published announcement', 'announcement.update': 'Updated announcement', 'announcement.delete': 'Deleted announcement',
    'admin.invite': 'Invited admin', 'admin.set_role': 'Changed admin role', 'admin.revoke': 'Revoked admin', 'admin.reinstate': 'Reinstated admin',
    'admin.activated': 'Admin activated', 'ticket.create': 'Opened ticket', 'ticket.update': 'Updated ticket', 'ticket.reply': 'Replied to ticket',
    'user.sign_out': 'Signed user out', 'user.disable': 'Disabled login', 'user.enable': 'Enabled login',
  };
  return labels[action] ?? action;
}
