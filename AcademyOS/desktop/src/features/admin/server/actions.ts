import 'server-only';
import type { NextRequest } from 'next/server';
import { adminSupabase } from '@/server/supabase/admin';
import type { AdminIdentity } from '../lib/types';
import type { AdminAction } from '../lib/permissions';
import { requestMeta } from './auth';

export class AdminActionError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function failure(error: { code?: string; message?: string }) {
  const message = error.message ?? '';
  switch (error.code) {
    case '42501': return new AdminActionError(message || 'Your admin role cannot perform this action.', 403);
    case 'P0002': return new AdminActionError(message || 'That record was not found.', 404);
    case '23505': return new AdminActionError(/already/i.test(message) && !/duplicate key/i.test(message) ? message : 'That code or email is already in use.', 409);
    case '22023': return new AdminActionError(message, 400);
    case '23514': case '22P02': case '22007': case '22008': case '23502': case '22003': case '23503':
      return new AdminActionError('Check the details and try again.', 400);
    case '57014': case '40001': case '40P01':
      return new AdminActionError('The database is busy right now. Try again in a moment.', 503);
    case 'PGRST202': case '42P01': case '42883':
      return new AdminActionError('The admin console storage is awaiting setup.', 503);
    default: return new AdminActionError('The change could not be saved. Try again shortly.', 503);
  }
}

/**
 * Runs one admin mutation. The RPC re-verifies the admin's role, performs the change and
 * writes the audit row in the same transaction.
 */
export async function runAdminAction<T = Record<string, unknown>>(admin: AdminIdentity, action: AdminAction, args: Record<string, unknown>, request: NextRequest): Promise<T> {
  const { ip, userAgent } = requestMeta(request);
  const call = () => adminSupabase().rpc('academyos_platform_admin_apply', {
    p_actor: admin.userId, p_action: action, p_args: args, p_ip: ip, p_user_agent: userAgent,
  });
  let { data, error } = await call();
  // The RPC is one transaction, so a statement timeout or serialization failure rolled back cleanly: retry once.
  if (error && ['57014', '40001', '40P01'].includes(error.code ?? '')) ({ data, error } = await call());
  if (error) throw failure(error);
  return (data ?? {}) as T;
}
