import 'server-only';
import { adminSupabase } from '@/server/supabase/admin';
import { adminRoles, type AdminIdentity, type AdminRole } from '../lib/types';

/**
 * Looks up (and on first verified sign-in, activates) the platform admin row for an account.
 * `verifiedEmail` must already be a verified address. Returns null for anyone else.
 */
export async function lookupPlatformAdmin(userId: string, verifiedEmail: string): Promise<AdminIdentity | null> {
  const { data, error } = await adminSupabase().rpc('academyos_platform_admin_session', { p_user: userId, p_email: verifiedEmail });
  if (error) {
    // Before the migration is applied the console simply does not exist.
    if (error.code === 'PGRST202' || error.code === '42P01' || error.code === '42883') return null;
    throw error;
  }
  const row = data as { id: string; user_id: string; email: string; name: string; role: string } | null;
  if (!row || !(adminRoles as readonly string[]).includes(row.role)) return null;
  return { id: row.id, userId: row.user_id, email: row.email, name: row.name, role: row.role as AdminRole };
}
