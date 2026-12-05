import 'server-only';
import { adminSupabase } from '@/server/supabase/admin';
import type {
  AdminIdentity, Announcement, AuditEntry, FeatureFlag, Invoice, InvoiceLine, Payment, Plan, PlatformAdmin, Subscription,
  TenantMember, TenantNote, TenantOverride, TenantRow, Ticket, TicketMessage, UserResult,
} from '../lib/types';

/*
 * Server-side reads for the admin console. Every export takes the verified AdminIdentity
 * so a caller cannot reach the service-role client without passing a guard first.
 */
type Row = Record<string, unknown>;
const db = () => adminSupabase();
const num = (value: unknown) => Number(value ?? 0);
const str = (value: unknown) => (value == null ? '' : String(value));
const opt = (value: unknown) => (value == null ? null : String(value));
const optNum = (value: unknown) => (value == null ? null : Number(value));
const today = () => new Date().toISOString().slice(0, 10);

function must<T>(result: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (result.error) throw Object.assign(new Error(result.error.message), { code: result.error.code });
  return result.data as T;
}

function tenantRow(row: Row): TenantRow {
  return {
    id: str(row.id), slug: str(row.slug), schoolName: str(row.school_name), createdAt: str(row.created_at), updatedAt: str(row.updated_at),
    ownerId: str(row.owner_id), ownerEmail: str(row.owner_email), ownerName: str(row.owner_name),
    campuses: num(row.campuses), staff: num(row.staff), students: num(row.students),
    planId: opt(row.plan_id), planName: opt(row.plan_name), planCode: opt(row.plan_code),
    status: (str(row.status) || 'none') as TenantRow['status'], billingCycle: (opt(row.billing_cycle) as TenantRow['billingCycle']),
    trialEndsAt: opt(row.trial_ends_at), currentPeriodEnd: opt(row.current_period_end), deletionScheduledFor: opt(row.deletion_scheduled_for),
    discountPercent: num(row.discount_percent), monthlyValue: num(row.monthly_value),
    lastActiveAt: opt(row.last_active_at), activeUsers30d: num(row.active_users_30d), users: num(row.users),
    overdueInvoices: num(row.overdue_invoices), outstanding: num(row.outstanding),
  };
}
function planRow(row: Row, tenants = 0): Plan {
  return {
    id: str(row.id), code: str(row.code), name: str(row.name), description: str(row.description),
    priceMonthly: num(row.price_monthly_inr), priceYearly: num(row.price_yearly_inr),
    maxStudents: optNum(row.max_students), maxStaff: optNum(row.max_staff), maxCampuses: optNum(row.max_campuses), storageGb: optNum(row.storage_gb),
    features: (row.features ?? {}) as Record<string, boolean>, trialDays: num(row.trial_days), active: !!row.active, isDefault: !!row.is_default,
    sortOrder: num(row.sort_order), tenants, createdAt: str(row.created_at), updatedAt: str(row.updated_at),
  };
}
function subscriptionRow(row: Row): Subscription {
  return {
    workspaceId: str(row.workspace_id), planId: opt(row.plan_id), status: str(row.status) as Subscription['status'], previousStatus: opt(row.previous_status),
    billingCycle: (str(row.billing_cycle) || 'monthly') as Subscription['billingCycle'], seats: optNum(row.seats), discountPercent: num(row.discount_percent),
    currentPeriodStart: opt(row.current_period_start), currentPeriodEnd: opt(row.current_period_end), trialEndsAt: opt(row.trial_ends_at),
    suspendedReason: opt(row.suspended_reason), suspendedAt: opt(row.suspended_at), cancelledAt: opt(row.cancelled_at),
    deletionScheduledFor: opt(row.deletion_scheduled_for), billingEmail: opt(row.billing_email), notes: str(row.notes),
    createdAt: str(row.created_at), updatedAt: str(row.updated_at),
  };
}
function invoiceRow(row: Row, schoolName = ''): Invoice {
  const status = str(row.status) as Invoice['status'];
  const due = opt(row.due_date);
  return {
    id: str(row.id), number: str(row.number), workspaceId: str(row.workspace_id), schoolName, planId: opt(row.plan_id), status,
    lineItems: (Array.isArray(row.line_items) ? row.line_items : []) as InvoiceLine[], subtotal: num(row.subtotal), discountAmount: num(row.discount_amount),
    gstRate: num(row.gst_rate), gstAmount: num(row.gst_amount), total: num(row.total), amountPaid: num(row.amount_paid),
    periodStart: opt(row.period_start), periodEnd: opt(row.period_end), dueDate: due, notes: str(row.notes),
    issuedAt: opt(row.issued_at), paidAt: opt(row.paid_at), voidedAt: opt(row.voided_at), createdAt: str(row.created_at),
    overdue: status === 'issued' && !!due && due < today(),
  };
}
function announcementRow(row: Row): Announcement {
  return {
    id: str(row.id), title: str(row.title), body: str(row.body), severity: str(row.severity) as Announcement['severity'],
    audience: str(row.audience) as Announcement['audience'], planIds: (row.plan_ids as string[]) ?? [], workspaceIds: (row.workspace_ids as string[]) ?? [],
    startsAt: str(row.starts_at), endsAt: opt(row.ends_at), dismissible: !!row.dismissible, active: !!row.active,
    createdAt: str(row.created_at), updatedAt: str(row.updated_at),
  };
}
function adminRow(row: Row): PlatformAdmin {
  return {
    id: str(row.id), userId: opt(row.user_id), email: str(row.email), name: str(row.name), role: str(row.role) as PlatformAdmin['role'],
    status: str(row.status) as PlatformAdmin['status'], activatedAt: opt(row.activated_at), revokedAt: opt(row.revoked_at),
    lastSeenAt: opt(row.last_seen_at), createdAt: str(row.created_at),
  };
}
function auditRow(row: Row): AuditEntry {
  return {
    id: num(row.id), actorEmail: str(row.actor_email), actorRole: str(row.actor_role), action: str(row.action), targetType: str(row.target_type),
    targetId: str(row.target_id), workspaceId: opt(row.workspace_id), before: row.before ?? null, after: row.after ?? null,
    ip: opt(row.ip), userAgent: opt(row.user_agent), createdAt: str(row.created_at),
  };
}

async function schoolNames(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map<string, string>();
  const rows = must(await db().from('academyos_workspaces').select('id,school_name').in('id', unique)) as Row[];
  return new Map(rows.map(row => [str(row.id), str(row.school_name)]));
}

// Tenants ----------------------------------------------------------------------------------

export async function listTenants(_admin: AdminIdentity) {
  const rows = must(await db().rpc('academyos_platform_tenants')) as Row[];
  return rows.map(tenantRow);
}

export async function listPlans(_admin: AdminIdentity) {
  const [plans, subs] = await Promise.all([
    db().from('academyos_platform_plans').select('*').order('sort_order').order('price_monthly_inr'),
    db().from('academyos_tenant_subscriptions').select('plan_id'),
  ]);
  const counts = new Map<string, number>();
  for (const row of must(subs) as Row[]) if (row.plan_id) counts.set(str(row.plan_id), (counts.get(str(row.plan_id)) ?? 0) + 1);
  return (must(plans) as Row[]).map(row => planRow(row, counts.get(str(row.id)) ?? 0));
}

export async function listFlags(_admin: AdminIdentity): Promise<FeatureFlag[]> {
  const [flags, overrides] = await Promise.all([
    db().from('academyos_feature_flags').select('*').order('key'),
    db().from('academyos_tenant_feature_overrides').select('flag_key'),
  ]);
  const counts = new Map<string, number>();
  for (const row of must(overrides) as Row[]) counts.set(str(row.flag_key), (counts.get(str(row.flag_key)) ?? 0) + 1);
  return (must(flags) as Row[]).map(row => ({
    key: str(row.key), name: str(row.name), description: str(row.description), defaultEnabled: !!row.default_enabled,
    overrides: counts.get(str(row.key)) ?? 0, createdAt: str(row.created_at), updatedAt: str(row.updated_at),
  }));
}

export async function tenantDetail(admin: AdminIdentity, workspaceId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) return null;
  const workspace = must(await db().from('academyos_workspaces').select('id,slug,school_name,owner_id,configuration,created_at,updated_at,revision')
    .eq('id', workspaceId).maybeSingle()) as Row | null;
  if (!workspace) return null;
  const [tenants, subscription, members, notes, overrides, flags, plans, invoices, audit, security, tickets, features, storage] = await Promise.all([
    db().rpc('academyos_platform_tenants', { p_workspace: workspaceId }).then(result => (must(result) as Row[]).map(tenantRow)),
    db().from('academyos_tenant_subscriptions').select('*').eq('workspace_id', workspaceId).maybeSingle(),
    db().rpc('academyos_platform_tenant_members', { p_workspace: workspaceId }),
    db().from('academyos_tenant_notes').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(50),
    db().from('academyos_tenant_feature_overrides').select('*').eq('workspace_id', workspaceId),
    listFlags(admin),
    listPlans(admin),
    db().from('academyos_platform_invoices').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(50),
    db().from('academyos_platform_audit_log').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(25),
    db().rpc('academyos_platform_tenant_security', { p_workspace: workspaceId }),
    db().from('academyos_support_tickets').select('*').eq('workspace_id', workspaceId).order('updated_at', { ascending: false }).limit(20),
    db().rpc('academyos_tenant_features', { p_workspace: workspaceId }),
    db().rpc('academyos_platform_tenant_storage', { p_workspace: workspaceId }),
  ]);
  const tenant = tenants.find(row => row.id === workspaceId)!;
  const configuration = (workspace.configuration ?? {}) as {
    school?: Record<string, string>; campuses?: { id: string; name: string; city?: string; code?: string; address?: string }[];
    academic?: { name?: string; grades?: string[] }; classes?: unknown[]; departments?: unknown[]; brand?: { color?: string; initials?: string };
    activity?: { id: string; text: string }[];
  };
  const subRow = must(subscription) as Row | null;
  return {
    tenant,
    school: {
      name: str(workspace.school_name), slug: str(workspace.slug), legalName: str(configuration.school?.legalName), email: str(configuration.school?.email),
      phone: str(configuration.school?.phone), board: str(configuration.school?.board), address: str(configuration.school?.address),
      timezone: str(configuration.school?.timezone), academicYear: str(configuration.academic?.name), grades: configuration.academic?.grades?.length ?? 0,
      classes: Array.isArray(configuration.classes) ? configuration.classes.length : 0,
      departments: Array.isArray(configuration.departments) ? configuration.departments.length : 0,
      brandColor: str(configuration.brand?.color), initials: str(configuration.brand?.initials), revision: num(workspace.revision),
    },
    campuses: (configuration.campuses ?? []).map(campus => ({ id: campus.id, name: campus.name, city: campus.city ?? '', code: campus.code ?? '', address: campus.address ?? '' })),
    recentSetup: (configuration.activity ?? []).slice(0, 8),
    subscription: subRow ? subscriptionRow(subRow) : null,
    members: (must(members) as Row[]).map((row): TenantMember => ({
      memberId: str(row.member_id), name: str(row.name), email: str(row.email), role: str(row.role), status: str(row.status),
      userId: opt(row.user_id), kind: str(row.kind) as TenantMember['kind'], lastActiveAt: opt(row.last_active_at), banned: !!row.banned,
    })),
    notes: (must(notes) as Row[]).map((row): TenantNote => ({ id: str(row.id), body: str(row.body), authorEmail: str(row.author_email), createdAt: str(row.created_at) })),
    overrides: (must(overrides) as Row[]).map((row): TenantOverride => ({ flagKey: str(row.flag_key), enabled: !!row.enabled, reason: str(row.reason), updatedAt: str(row.updated_at) })),
    flags, plans,
    features: (must(features) ?? {}) as Record<string, boolean>,
    storageBytes: Number(storage.data ?? 0),
    invoices: (must(invoices) as Row[]).map(row => invoiceRow(row, str(workspace.school_name))),
    audit: (must(audit) as Row[]).map(auditRow),
    security: (must(security) ?? {}) as { expired_sessions: { at: string; email: string; kind: string }[]; recent_sign_ins: { at: string; email: string; kind: string }[]; disabled_accounts: number },
    tickets: (must(tickets) as Row[]).map(row => ticketRow(row, str(workspace.school_name), new Map())),
  };
}
export type TenantDetail = NonNullable<Awaited<ReturnType<typeof tenantDetail>>>;

/** Full JSON export of one school's records held by the platform (service-role read, audited by the caller). */
export async function tenantExport(admin: AdminIdentity, workspaceId: string) {
  const detail = await tenantDetail(admin, workspaceId);
  if (!detail) return null;
  const [workspace, invitations, family, payments] = await Promise.all([
    db().from('academyos_workspaces').select('*').eq('id', workspaceId).single(),
    db().from('academyos_invitations').select('id,member_id,email,name,role,status,delivery_status,created_at,accepted_at').eq('workspace_id', workspaceId),
    db().from('academyos_family_links').select('id,student_id,role,email,accepted_at,revoked_at').eq('workspace_id', workspaceId),
    detail.invoices.length ? db().from('academyos_platform_payments').select('*').in('invoice_id', detail.invoices.map(invoice => invoice.id)) : Promise.resolve({ data: [], error: null }),
  ]);
  return {
    exportedAt: new Date().toISOString(), exportedBy: admin.email,
    workspace: must(workspace), invitations: must(invitations), familyLinks: must(family),
    subscription: detail.subscription, invoices: detail.invoices, payments: must(payments), notes: detail.notes,
    featureOverrides: detail.overrides, effectiveFeatures: detail.features,
  };
}

// Overview ---------------------------------------------------------------------------------

export async function overview(admin: AdminIdentity) {
  const [tenants, activity, invoices] = await Promise.all([
    listTenants(admin),
    db().rpc('academyos_platform_activity_stats'),
    db().from('academyos_platform_invoices').select('id,number,workspace_id,status,total,amount_paid,due_date,created_at,issued_at,paid_at').in('status', ['issued', 'paid']),
  ]);
  const stats = (must(activity) ?? {}) as { active_7d: number; active_30d: number; accounts: number; signups_30d: number };
  const invoiceRows = must(invoices) as Row[];
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const day = today();
  const issued = invoiceRows.filter(row => row.status === 'issued');
  const overdue = issued.filter(row => row.due_date && str(row.due_date) < day);
  const mrr = tenants.reduce((sum, row) => sum + row.monthlyValue, 0);
  const counts = { total: tenants.length, active: 0, trialing: 0, past_due: 0, suspended: 0, cancelled: 0, none: 0 } as Record<string, number>;
  for (const row of tenants) counts[row.status] = (counts[row.status] ?? 0) + 1;

  // Tenants over time: cumulative schools at the end of each of the last 12 months.
  const growth = Array.from({ length: 12 }, (_, index) => {
    const end = new Date(now.getFullYear(), now.getMonth() - 10 + index, 1);
    const label = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    return {
      month: label.toISOString().slice(0, 7),
      total: tenants.filter(row => new Date(row.createdAt) < end).length,
      added: tenants.filter(row => new Date(row.createdAt) >= label && new Date(row.createdAt) < end).length,
    };
  });
  // Paid revenue by month for the same window.
  const revenue = growth.map(point => ({
    month: point.month,
    amount: invoiceRows.filter(row => row.status === 'paid' && str(row.paid_at).slice(0, 7) === point.month).reduce((sum, row) => sum + num(row.total), 0),
  }));

  const nowMs = now.getTime();
  const risk = tenants.flatMap(row => {
    const reasons: { label: string; tone: 'warning' | 'critical' }[] = [];
    if (row.status === 'suspended') reasons.push({ label: 'Suspended', tone: 'critical' });
    if (row.overdueInvoices) reasons.push({ label: row.overdueInvoices + ' overdue invoice' + (row.overdueInvoices > 1 ? 's' : ''), tone: 'critical' });
    if (row.status === 'past_due') reasons.push({ label: 'Payment past due', tone: 'warning' });
    if (row.status === 'trialing' && row.trialEndsAt) {
      const days = Math.ceil((new Date(row.trialEndsAt).getTime() - nowMs) / 86400000);
      if (days < 0) reasons.push({ label: 'Trial expired', tone: 'critical' });
      else if (days <= 7) reasons.push({ label: 'Trial ends in ' + days + (days === 1 ? ' day' : ' days'), tone: 'warning' });
    }
    if (!['suspended', 'cancelled'].includes(row.status) && (!row.lastActiveAt || nowMs - new Date(row.lastActiveAt).getTime() > 14 * 86400000))
      reasons.push({ label: 'No activity in 14 days', tone: 'warning' });
    return reasons.length ? [{ tenant: row, reasons }] : [];
  }).sort((a, b) => b.reasons.filter(r => r.tone === 'critical').length - a.reasons.filter(r => r.tone === 'critical').length);

  return {
    counts,
    addedThisMonth: tenants.filter(row => row.createdAt >= monthStart).length,
    staff: tenants.reduce((sum, row) => sum + row.staff, 0),
    students: tenants.reduce((sum, row) => sum + row.students, 0),
    active7d: num(stats.active_7d), active30d: num(stats.active_30d), accounts: num(stats.accounts), signups30d: num(stats.signups_30d),
    mrr, arr: mrr * 12,
    due: { count: issued.length - overdue.length, amount: issued.filter(row => !overdue.includes(row)).reduce((sum, row) => sum + num(row.total) - num(row.amount_paid), 0) },
    overdue: { count: overdue.length, amount: overdue.reduce((sum, row) => sum + num(row.total) - num(row.amount_paid), 0) },
    growth, revenue,
    recent: tenants.slice(0, 6),
    risk: risk.slice(0, 8),
  };
}

// Billing ----------------------------------------------------------------------------------

export async function listSubscriptions(admin: AdminIdentity) {
  const [tenants, subs, plans] = await Promise.all([
    listTenants(admin),
    db().from('academyos_tenant_subscriptions').select('*'),
    listPlans(admin),
  ]);
  const byWorkspace = new Map((must(subs) as Row[]).map(row => [str(row.workspace_id), subscriptionRow(row)]));
  return { rows: tenants.map(tenant => ({ tenant, subscription: byWorkspace.get(tenant.id) ?? null })), plans };
}

export async function listInvoices(admin: AdminIdentity, filter: { status?: string; workspace?: string } = {}) {
  let query = db().from('academyos_platform_invoices').select('*').order('created_at', { ascending: false }).limit(500);
  if (filter.workspace && /^[0-9a-f-]{36}$/i.test(filter.workspace)) query = query.eq('workspace_id', filter.workspace);
  if (filter.status && ['draft', 'issued', 'paid', 'void'].includes(filter.status)) query = query.eq('status', filter.status);
  if (filter.status === 'overdue') query = query.eq('status', 'issued').lt('due_date', today());
  const rows = must(await query) as Row[];
  const names = await schoolNames(rows.map(row => str(row.workspace_id)));
  return rows.map(row => invoiceRow(row, names.get(str(row.workspace_id)) ?? 'Unknown school'));
}

export async function invoiceDetail(admin: AdminIdentity, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = must(await db().from('academyos_platform_invoices').select('*').eq('id', id).maybeSingle()) as Row | null;
  if (!row) return null;
  const [workspace, payments, subscription, plan] = await Promise.all([
    db().from('academyos_workspaces').select('id,school_name,slug,owner_id,configuration').eq('id', str(row.workspace_id)).single(),
    db().from('academyos_platform_payments').select('*').eq('invoice_id', id).order('paid_on'),
    db().from('academyos_tenant_subscriptions').select('billing_email').eq('workspace_id', str(row.workspace_id)).maybeSingle(),
    row.plan_id ? db().from('academyos_platform_plans').select('name').eq('id', str(row.plan_id)).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const school = must(workspace) as Row;
  const config = (school.configuration ?? {}) as { school?: Record<string, string> };
  const owner = await db().auth.admin.getUserById(str(school.owner_id));
  return {
    invoice: invoiceRow(row, str(school.school_name)),
    payments: (must(payments) as Row[]).map((p): Payment => ({
      id: str(p.id), invoiceId: str(p.invoice_id), amount: num(p.amount), method: str(p.method) as Payment['method'],
      reference: str(p.reference), paidOn: str(p.paid_on), createdAt: str(p.created_at),
    })),
    billTo: {
      school: str(school.school_name), legalName: str(config.school?.legalName), address: str(config.school?.address),
      email: str((must(subscription) as Row | null)?.billing_email) || owner.data.user?.email || str(config.school?.email),
      phone: str(config.school?.phone),
    },
    planName: str((must(plan) as Row | null)?.name),
  };
}
export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof invoiceDetail>>>;

// Product ----------------------------------------------------------------------------------

export async function listAnnouncements(_admin: AdminIdentity) {
  return (must(await db().from('academyos_platform_announcements').select('*').order('created_at', { ascending: false }).limit(200)) as Row[]).map(announcementRow);
}

// People -----------------------------------------------------------------------------------

export async function searchUsers(_admin: AdminIdentity, query: string): Promise<UserResult[]> {
  const rows = must(await db().rpc('academyos_platform_user_search', { p_query: query.slice(0, 120), p_limit: 60 })) as Row[];
  return rows.map(row => ({
    userId: str(row.user_id), email: str(row.email), name: str(row.name), createdAt: str(row.created_at), lastSignInAt: opt(row.last_sign_in_at),
    confirmed: !!row.confirmed, banned: !!row.banned, lastActiveAt: opt(row.last_active_at), activeSessions: num(row.active_sessions),
    memberships: (row.memberships as UserResult['memberships']) ?? [], platformRole: (opt(row.platform_role) as UserResult['platformRole']),
  }));
}

export async function listAdmins(_admin: AdminIdentity) {
  return (must(await db().from('academyos_platform_admins').select('*').order('status').order('created_at')) as Row[]).map(adminRow);
}

// Support ----------------------------------------------------------------------------------

function ticketRow(row: Row, schoolName: string | null, admins: Map<string, string>): Ticket {
  return {
    id: str(row.id), number: num(row.number), workspaceId: opt(row.workspace_id), schoolName, subject: str(row.subject),
    status: str(row.status) as Ticket['status'], priority: str(row.priority) as Ticket['priority'], requesterEmail: str(row.requester_email),
    assigneeId: opt(row.assignee_id), assigneeEmail: row.assignee_id ? admins.get(str(row.assignee_id)) ?? null : null,
    createdAt: str(row.created_at), updatedAt: str(row.updated_at),
  };
}

export async function listTickets(admin: AdminIdentity, filter: { status?: string } = {}) {
  let query = db().from('academyos_support_tickets').select('*').order('updated_at', { ascending: false }).limit(300);
  if (filter.status === 'active') query = query.in('status', ['open', 'pending']);
  else if (filter.status && ['open', 'pending', 'resolved', 'closed'].includes(filter.status)) query = query.eq('status', filter.status);
  const [rows, admins] = await Promise.all([query, listAdmins(admin)]);
  const tickets = must(rows) as Row[];
  const names = await schoolNames(tickets.map(row => str(row.workspace_id)));
  const emails = new Map(admins.map(item => [item.id, item.email]));
  return { tickets: tickets.map(row => ticketRow(row, row.workspace_id ? names.get(str(row.workspace_id)) ?? null : null, emails)), admins };
}

export async function ticketDetail(admin: AdminIdentity, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = must(await db().from('academyos_support_tickets').select('*').eq('id', id).maybeSingle()) as Row | null;
  if (!row) return null;
  const [messages, admins, names] = await Promise.all([
    db().from('academyos_support_messages').select('*').eq('ticket_id', id).order('created_at'),
    listAdmins(admin),
    schoolNames([str(row.workspace_id)]),
  ]);
  const emails = new Map(admins.map(item => [item.id, item.email]));
  return {
    ticket: ticketRow(row, row.workspace_id ? names.get(str(row.workspace_id)) ?? null : null, emails),
    messages: (must(messages) as Row[]).map((m): TicketMessage => ({ id: str(m.id), body: str(m.body), internal: !!m.internal, authorEmail: str(m.author_email), createdAt: str(m.created_at) })),
    admins: admins.filter(item => item.status === 'active'),
  };
}

// Audit ------------------------------------------------------------------------------------

export const auditPageSize = 50;
export async function listAudit(_admin: AdminIdentity, filter: { action?: string; actor?: string; workspace?: string; target?: string; from?: string; to?: string; page?: number }) {
  let query = db().from('academyos_platform_audit_log').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (filter.action && /^[a-z_]+(\.[a-z_]+)?$/.test(filter.action)) query = filter.action.includes('.') ? query.eq('action', filter.action) : query.like('action', filter.action + '.%');
  if (filter.actor) query = query.ilike('actor_email', '%' + filter.actor.replace(/[%_\\]/g, c => '\\' + c).slice(0, 120) + '%');
  if (filter.workspace && /^[0-9a-f-]{36}$/i.test(filter.workspace)) query = query.eq('workspace_id', filter.workspace);
  if (filter.target) query = query.eq('target_id', filter.target.slice(0, 80));
  if (filter.from && /^\d{4}-\d{2}-\d{2}$/.test(filter.from)) query = query.gte('created_at', filter.from);
  if (filter.to && /^\d{4}-\d{2}-\d{2}$/.test(filter.to)) query = query.lt('created_at', new Date(new Date(filter.to + 'T00:00:00Z').getTime() + 86400000).toISOString());
  const page = Math.max(0, Math.min(1000, filter.page ?? 0));
  const result = await query.range(page * auditPageSize, page * auditPageSize + auditPageSize - 1);
  const rows = must(result) as Row[];
  const names = await schoolNames(rows.map(row => str(row.workspace_id)));
  return { entries: rows.map(auditRow), total: result.count ?? rows.length, page, schools: Object.fromEntries(names) };
}

// System -----------------------------------------------------------------------------------

export async function systemHealth(_admin: AdminIdentity) {
  const started = Date.now();
  const stats = must(await db().rpc('academyos_platform_system_stats')) as {
    database_bytes: number; postgres_version: string; table_count: number; tables: { name: string; rows: number; bytes: number }[];
    signup_verification: { buckets: number; sends_24h: number; attempts_24h: number; in_flight: number };
    account_signups: { buckets: number; attempts_24h: number }; invite_lockouts: number;
    sessions: { active: number; expired_7d: number }; cron_installed: boolean;
  };
  const latency = Date.now() - started;
  const [failedDeliveries, overdue] = await Promise.all([
    db().from('academyos_invitations').select('id,email,delivery_status,created_at,workspace_id').eq('delivery_status', 'failed').order('created_at', { ascending: false }).limit(8),
    db().from('academyos_platform_invoices').select('id', { count: 'exact', head: true }).eq('status', 'issued').lt('due_date', today()),
  ]);
  return {
    stats, latency,
    failedDeliveries: (failedDeliveries.data ?? []) as { id: string; email: string; delivery_status: string; created_at: string }[],
    overdueInvoices: overdue.count ?? 0,
    version: process.env.NEXT_PUBLIC_APP_VERSION || 'local', node: process.version,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    supabaseHost: (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').host.split('.')[0]; } catch { return ''; } })(),
  };
}

/** Lightweight index for the command palette. */
export async function paletteIndex(_admin: AdminIdentity) {
  // Plain table reads (no usage aggregates) so typing in the palette stays fast.
  const [schools, subs] = await Promise.all([
    db().from('academyos_workspaces').select('id,slug,school_name').order('school_name').limit(2000),
    db().from('academyos_tenant_subscriptions').select('workspace_id,status'),
  ]);
  const status = new Map((must(subs) as Row[]).map(row => [str(row.workspace_id), str(row.status)]));
  return (must(schools) as Row[]).map(row => ({
    id: str(row.id), name: str(row.school_name), slug: str(row.slug), status: (status.get(str(row.id)) ?? 'none') as TenantRow['status'], owner: '',
  }));
}
