// Shared shapes for the platform admin console. Pure types: safe for client and server.

export const adminRoles = ['super_admin', 'billing', 'support', 'read_only'] as const;
export type AdminRole = (typeof adminRoles)[number];

export type AdminIdentity = { id: string; userId: string; email: string; name: string; role: AdminRole };

export const subscriptionStatuses = ['trialing', 'active', 'past_due', 'suspended', 'cancelled'] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];
export type TenantStatus = SubscriptionStatus | 'none';

export type TenantRow = {
  id: string; slug: string; schoolName: string; createdAt: string; updatedAt: string;
  ownerId: string; ownerEmail: string; ownerName: string;
  campuses: number; staff: number; students: number;
  planId: string | null; planName: string | null; planCode: string | null;
  status: TenantStatus; billingCycle: 'monthly' | 'yearly' | null;
  trialEndsAt: string | null; currentPeriodEnd: string | null; deletionScheduledFor: string | null;
  discountPercent: number; monthlyValue: number;
  lastActiveAt: string | null; activeUsers30d: number; users: number;
  overdueInvoices: number; outstanding: number;
};

export type Plan = {
  id: string; code: string; name: string; description: string;
  priceMonthly: number; priceYearly: number;
  maxStudents: number | null; maxStaff: number | null; maxCampuses: number | null; storageGb: number | null;
  features: Record<string, boolean>; trialDays: number; active: boolean; isDefault: boolean; sortOrder: number;
  tenants: number; createdAt: string; updatedAt: string;
};

export type Subscription = {
  workspaceId: string; planId: string | null; status: SubscriptionStatus; previousStatus: string | null;
  billingCycle: 'monthly' | 'yearly'; seats: number | null; discountPercent: number;
  currentPeriodStart: string | null; currentPeriodEnd: string | null; trialEndsAt: string | null;
  suspendedReason: string | null; suspendedAt: string | null; cancelledAt: string | null; deletionScheduledFor: string | null;
  billingEmail: string | null; notes: string; createdAt: string; updatedAt: string;
};

export const invoiceStatuses = ['draft', 'issued', 'paid', 'void'] as const;
export type InvoiceStatus = (typeof invoiceStatuses)[number];
export type InvoiceLine = { description: string; quantity: number; unit_amount: number };
export type Invoice = {
  id: string; number: string; workspaceId: string; schoolName: string; planId: string | null; status: InvoiceStatus;
  lineItems: InvoiceLine[]; subtotal: number; discountAmount: number; gstRate: number; gstAmount: number; total: number; amountPaid: number;
  periodStart: string | null; periodEnd: string | null; dueDate: string | null; notes: string;
  issuedAt: string | null; paidAt: string | null; voidedAt: string | null; createdAt: string; overdue: boolean;
};
export const paymentMethods = ['bank_transfer', 'upi', 'card', 'cheque', 'cash', 'other'] as const;
export type PaymentMethod = (typeof paymentMethods)[number];
export type Payment = { id: string; invoiceId: string; amount: number; method: PaymentMethod; reference: string; paidOn: string; createdAt: string };

export type FeatureFlag = { key: string; name: string; description: string; defaultEnabled: boolean; overrides: number; createdAt: string; updatedAt: string };
export type TenantOverride = { flagKey: string; enabled: boolean; reason: string; updatedAt: string };

export const announcementSeverities = ['info', 'success', 'warning', 'critical'] as const;
export type AnnouncementSeverity = (typeof announcementSeverities)[number];
export type Announcement = {
  id: string; title: string; body: string; severity: AnnouncementSeverity; audience: 'all' | 'plan' | 'tenants';
  planIds: string[]; workspaceIds: string[]; startsAt: string; endsAt: string | null; dismissible: boolean; active: boolean;
  createdAt: string; updatedAt: string;
};

export type PlatformAdmin = {
  id: string; userId: string | null; email: string; name: string; role: AdminRole; status: 'pending' | 'active' | 'revoked';
  activatedAt: string | null; revokedAt: string | null; lastSeenAt: string | null; createdAt: string;
};

export const ticketStatuses = ['open', 'pending', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof ticketStatuses)[number];
export const ticketPriorities = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof ticketPriorities)[number];
export type Ticket = {
  id: string; number: number; workspaceId: string | null; schoolName: string | null; subject: string; status: TicketStatus;
  priority: TicketPriority; requesterEmail: string; assigneeId: string | null; assigneeEmail: string | null; createdAt: string; updatedAt: string;
  messages?: number;
};
export type TicketMessage = { id: string; body: string; internal: boolean; authorEmail: string; createdAt: string };

export type AuditEntry = {
  id: number; actorEmail: string; actorRole: string; action: string; targetType: string; targetId: string; workspaceId: string | null;
  before: unknown; after: unknown; ip: string | null; userAgent: string | null; createdAt: string;
};

export type TenantMember = { memberId: string; name: string; email: string; role: string; status: string; userId: string | null; kind: 'owner' | 'staff' | 'family'; lastActiveAt: string | null; banned: boolean };

export type UserResult = {
  userId: string; email: string; name: string; createdAt: string; lastSignInAt: string | null; confirmed: boolean; banned: boolean;
  lastActiveAt: string | null; activeSessions: number; memberships: { workspace_id: string; school: string; role: string }[]; platformRole: AdminRole | null;
};

export type TenantNote = { id: string; body: string; authorEmail: string; createdAt: string };
