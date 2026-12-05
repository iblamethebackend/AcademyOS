import type { AdminRole } from './types';

/*
 * Mirrors academyos_platform_can() in the database. The database is the final authority;
 * this copy decides which controls the console shows and lets routes fail fast.
 */
export function adminCan(role: AdminRole, action: string) {
  if (role === 'super_admin') return true;
  if (role === 'billing') return /^(plan|subscription|invoice)\./.test(action)
    || ['tenant.change_plan', 'tenant.extend_trial', 'tenant.note_add', 'tenant.export'].includes(action);
  if (role === 'support') return action.startsWith('ticket.')
    || ['tenant.note_add', 'tenant.resend_owner_invite', 'tenant.export', 'user.sign_out'].includes(action);
  return false;
}

export const adminActions = [
  'plan.create', 'plan.update', 'plan.delete',
  'subscription.upsert', 'tenant.change_plan', 'tenant.extend_trial', 'tenant.suspend', 'tenant.reactivate',
  'tenant.schedule_deletion', 'tenant.cancel_deletion', 'tenant.note_add', 'tenant.note_delete', 'tenant.flag_set',
  'tenant.export', 'tenant.resend_owner_invite',
  'invoice.create', 'invoice.update', 'invoice.issue', 'invoice.void', 'invoice.record_payment',
  'flag.create', 'flag.update', 'flag.delete',
  'announcement.create', 'announcement.update', 'announcement.delete',
  'admin.invite', 'admin.set_role', 'admin.revoke', 'admin.reinstate',
  'ticket.create', 'ticket.update', 'ticket.reply',
  'user.sign_out', 'user.disable', 'user.enable',
] as const;
export type AdminAction = (typeof adminActions)[number];
export function isAdminAction(value: unknown): value is AdminAction {
  return typeof value === 'string' && (adminActions as readonly string[]).includes(value);
}

export const roleLabels: Record<AdminRole, string> = {
  super_admin: 'Super admin', billing: 'Billing', support: 'Support', read_only: 'Read only',
};
export const roleDescriptions: Record<AdminRole, string> = {
  super_admin: 'Everything, including the admin team, suspensions and account controls.',
  billing: 'Plans, subscriptions, invoices and trials.',
  support: 'Support tickets, tenant notes, owner invites and signing users out.',
  read_only: 'Can view every screen but cannot change anything.',
};
