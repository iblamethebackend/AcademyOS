import type { NextRequest } from 'next/server';
import { adminSupabase } from '@/server/supabase/admin';
import { invitationSite } from '@/features/people/lib/invitations';
import { isSameOrigin } from '@/server/http/request-origin';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { AdminActionError, runAdminAction } from '@/features/admin/server/actions';
import { isAdminAction } from '@/features/admin/lib/permissions';

// Every console mutation lands here. The RPC re-checks the admin's role and writes the audit row
// in the same transaction as the change.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return adminReply({ error: 'Invalid request origin.' }, 403);
  const raw = await request.text().catch(() => '');
  if (raw.length > 65536) return adminReply({ error: 'That request is too large.' }, 413);
  let body: { action?: unknown; args?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { body = null; }
  const action = body?.action;
  const args = body?.args ?? {};
  if (!isAdminAction(action) || !args || typeof args !== 'object' || Array.isArray(args))
    return adminReply({ error: 'Unknown admin action.' }, 400);
  if (action === 'tenant.export') return adminReply({ error: 'Use the export download instead.' }, 400);
  const guard = await adminApi(request, { mutation: true, action });
  if (guard.response) return guard.response;
  try {
    const result = await runAdminAction(guard.admin, action, args as Record<string, unknown>, request);
    if (action === 'tenant.resend_owner_invite') {
      const workspaceId = String((args as Record<string, unknown>).workspace_id ?? '');
      const admin = adminSupabase();
      const { data: workspace } = await admin.from('academyos_workspaces').select('owner_id').eq('id', workspaceId).maybeSingle();
      const owner = workspace ? await admin.auth.admin.getUserById(workspace.owner_id) : null;
      const email = owner?.data.user?.email;
      if (!email) return adminReply({ error: 'This school has no owner email to send to.' }, 409);
      const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo: invitationSite() + '/auth/callback?next=/reset-password' });
      if (error) return adminReply({ error: 'The sign-in email could not be sent. Try again in a few minutes.' }, 502);
      return adminReply({ ok: true, result: { sentTo: email } });
    }
    return adminReply({ ok: true, result });
  } catch (error) {
    if (error instanceof AdminActionError) return adminReply({ error: error.message }, error.status);
    return adminReply({ error: 'The change could not be saved. Try again shortly.' }, 503);
  }
}
