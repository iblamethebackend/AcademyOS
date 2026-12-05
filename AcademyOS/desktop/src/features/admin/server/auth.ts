import 'server-only';
import { cache } from 'react';
import { redirect, unstable_rethrow } from 'next/navigation';
import { connection, NextResponse, type NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { serverSupabase } from '@/server/supabase/server';
import { lookupPlatformAdmin } from './admin-lookup';
import { liveSupabase } from '@/shared/lib/supabase/config';
import { verifiedAccountEmail } from '@/features/account/server/account-onboarding';
import { isSameOrigin } from '@/server/http/request-origin';
import { adminCan } from '../lib/permissions';
import type { AdminIdentity } from '../lib/types';

type AdminSession = { state: 'signed-out' } | { state: 'denied' } | { state: 'unavailable' } | { state: 'admin'; admin: AdminIdentity };

/** The verified account's active platform admin row, or null. */
export async function platformAdminForUser(user: User | null): Promise<AdminIdentity | null> {
  const email = verifiedAccountEmail(user);
  return user && email ? lookupPlatformAdmin(user.id, email) : null;
}

/** One lookup per request, shared by the admin layout, pages and server helpers. */
export const currentPlatformAdmin = cache(async (): Promise<AdminSession> => {
  // Always per-request: never prerender the console at build time.
  await connection();
  if (!liveSupabase) return { state: 'signed-out' };
  try {
    const client = await serverSupabase();
    const { data: { user }, error } = await client.auth.getUser();
    if (error && (error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500)) return { state: 'unavailable' };
    if (!user) return { state: 'signed-out' };
    const admin = await platformAdminForUser(user);
    return admin ? { state: 'admin', admin } : { state: 'denied' };
  } catch (error) {
    unstable_rethrow(error);
    return { state: 'unavailable' };
  }
});

/** Page guard: signed-out visitors go to sign-in, everyone else without console access goes home. */
export async function requireAdminPage(path = '/admin'): Promise<AdminIdentity> {
  const session = await currentPlatformAdmin();
  if (session.state === 'admin') return session.admin;
  if (session.state === 'signed-out') redirect('/login?next=' + encodeURIComponent(path));
  if (session.state === 'unavailable') throw new Error('The admin console could not verify your account. Try again shortly.');
  redirect('/dashboard');
}

export const adminReply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });

/**
 * Route guard for /api/admin/**. Mutations must be same-origin. `action` (when given)
 * must be allowed for the caller's role; the database re-checks inside the RPC.
 */
export async function adminApi(request: NextRequest, options: { mutation?: boolean; action?: string } = {}):
  Promise<{ admin: AdminIdentity; response?: never } | { admin?: never; response: NextResponse }> {
  if (options.mutation && !isSameOrigin(request)) return { response: adminReply({ error: 'Invalid request origin.' }, 403) };
  const session = await currentPlatformAdmin();
  if (session.state === 'signed-out') return { response: adminReply({ error: 'Sign in to continue.' }, 401) };
  if (session.state === 'unavailable') return { response: adminReply({ error: 'Account verification is temporarily unavailable.' }, 503) };
  if (session.state === 'denied') return { response: adminReply({ error: 'Platform admin access is required.' }, 403) };
  if (options.action && !adminCan(session.admin.role, options.action))
    return { response: adminReply({ error: 'Your admin role cannot perform this action.' }, 403) };
  return { admin: session.admin };
}

export function requestMeta(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return { ip: forwarded || request.headers.get('x-real-ip') || null, userAgent: request.headers.get('user-agent') };
}
