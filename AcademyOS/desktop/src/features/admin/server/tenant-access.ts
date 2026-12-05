import 'server-only';
import { cache } from 'react';
import { adminSupabase } from '@/server/supabase/admin';
import type { AnnouncementSeverity, TenantStatus } from '../lib/types';

/*
 * What the school app reads from the platform: lifecycle state, plan limits, live
 * announcements and feature flags. Reads use the service role on the server only.
 * If the platform tables are unavailable the school app keeps working (fail open)
 * rather than locking every school out because of a billing-side outage.
 */

export type TenantAnnouncement = { id: string; title: string; body: string; severity: AnnouncementSeverity; dismissible: boolean; startsAt: string };
export type TenantLimits = { maxStudents: number | null; maxStaff: number | null; maxCampuses: number | null; storageGb: number | null };
export type TenantAccess = {
  status: TenantStatus;
  blocked: boolean;
  trialExpired: boolean;
  trialEndsAt: string | null;
  reason: string | null;
  deletionScheduledFor: string | null;
  planName: string | null;
  limits: TenantLimits | null;
  announcements: TenantAnnouncement[];
};

const open: TenantAccess = {
  status: 'none', blocked: false, trialExpired: false, trialEndsAt: null, reason: null, deletionScheduledFor: null,
  planName: null, limits: null, announcements: [],
};

export const billingContact = {
  email: process.env.ACADEMYOS_BILLING_EMAIL?.trim() || '',
  href: process.env.ACADEMYOS_BILLING_EMAIL?.trim() ? 'mailto:' + process.env.ACADEMYOS_BILLING_EMAIL.trim() : '/contact',
};

/** Lifecycle state for one school, read once per request. */
export const tenantAccess = cache(async (workspaceId: string | null | undefined): Promise<TenantAccess> => {
  if (!workspaceId) return open;
  try {
    const { data, error } = await adminSupabase().rpc('academyos_tenant_access', { p_workspace: workspaceId });
    if (error || !data) return open;
    const row = data as {
      status: TenantStatus; trial_expired: boolean; trial_ends_at: string | null; reason: string | null; deletion_scheduled_for: string | null;
      plan: { name: string; max_students: number | null; max_staff: number | null; max_campuses: number | null; storage_gb: number | null } | null;
      announcements: { id: string; title: string; body: string; severity: AnnouncementSeverity; dismissible: boolean; starts_at: string }[];
    };
    return {
      status: row.status,
      blocked: row.status === 'suspended' || row.status === 'cancelled',
      trialExpired: !!row.trial_expired,
      trialEndsAt: row.trial_ends_at,
      reason: row.reason,
      deletionScheduledFor: row.deletion_scheduled_for,
      planName: row.plan?.name ?? null,
      limits: row.plan ? { maxStudents: row.plan.max_students, maxStaff: row.plan.max_staff, maxCampuses: row.plan.max_campuses, storageGb: row.plan.storage_gb } : null,
      announcements: (row.announcements ?? []).map(item => ({ id: item.id, title: item.title, body: item.body, severity: item.severity, dismissible: item.dismissible, startsAt: item.starts_at })),
    };
  } catch {
    return open;
  }
});

/**
 * Effective feature flags for a school: global default, overridden by the plan,
 * overridden by a per-school setting. Unknown flags read as false.
 */
export async function tenantFeatures(workspaceId: string): Promise<Record<string, boolean>> {
  try {
    const { data, error } = await adminSupabase().rpc('academyos_tenant_features', { p_workspace: workspaceId });
    return error || !data ? {} : data as Record<string, boolean>;
  } catch {
    return {};
  }
}

export async function tenantFeatureEnabled(workspaceId: string, key: string) {
  return (await tenantFeatures(workspaceId))[key] === true;
}

/** A friendly reason writes are refused for this school, or null when writes are allowed. */
export function writeBlockMessage(access: TenantAccess) {
  if (access.status === 'suspended') return 'This school workspace is suspended. Contact AcademyOS billing to restore access.';
  if (access.status === 'cancelled') return 'This school workspace has been cancelled. Contact AcademyOS to restore it.';
  if (access.trialExpired) return 'Your free trial has ended, so this workspace is read-only. Choose a plan to keep making changes.';
  return null;
}

type Usage = { students?: number; staff?: number; campuses?: number };

/**
 * Checks a proposed change against the plan. Only growth past a limit is refused, so a school
 * already over its limit can still edit and remove records.
 */
export function planLimitMessage(access: TenantAccess, current: Usage, next: Usage) {
  const limits = access.limits;
  if (!limits) return null;
  const checks: [keyof Usage, number | null, string][] = [
    ['students', limits.maxStudents, 'students'],
    ['staff', limits.maxStaff, 'staff seats'],
    ['campuses', limits.maxCampuses, 'campuses'],
  ];
  for (const [key, limit, label] of checks) {
    const before = current[key] ?? 0, after = next[key];
    if (limit == null || after == null || after <= before || after <= limit) continue;
    return `Your ${access.planName ?? 'current'} plan includes up to ${limit.toLocaleString('en-IN')} ${label}. Remove some or upgrade your plan to add more.`;
  }
  return null;
}

/** Combined guard for school-side write routes: lifecycle block first, then plan limits. */
export async function tenantWriteCheck(workspaceId: string, current: Usage = {}, next: Usage = {}) {
  const access = await tenantAccess(workspaceId);
  const blocked = writeBlockMessage(access);
  if (blocked) return { error: blocked, code: access.trialExpired && !access.blocked ? 'TRIAL_EXPIRED' : 'WORKSPACE_SUSPENDED', status: 403 } as const;
  const limit = planLimitMessage(access, current, next);
  if (limit) return { error: limit, code: 'PLAN_LIMIT', status: 403 } as const;
  return null;
}
