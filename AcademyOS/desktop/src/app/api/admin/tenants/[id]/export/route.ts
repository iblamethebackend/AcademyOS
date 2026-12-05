import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { AdminActionError, runAdminAction } from '@/features/admin/server/actions';
import { tenantExport } from '@/features/admin/server/data';

// JSON export of one school. The download is recorded in the audit log before any data leaves.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await adminApi(request, { action: 'tenant.export' });
  if (guard.response) return guard.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return adminReply({ error: 'That school was not found.' }, 404);
  try {
    await runAdminAction(guard.admin, 'tenant.export', { workspace_id: id, format: 'json' }, request);
    const data = await tenantExport(guard.admin, id);
    if (!data) return adminReply({ error: 'That school was not found.' }, 404);
    const slug = String((data.workspace as { slug?: string }).slug ?? 'school').replace(/[^a-z0-9-]/g, '');
    return new Response(JSON.stringify(data, null, 2), { headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="academyos-${slug}-${new Date().toISOString().slice(0, 10)}.json"`,
    } });
  } catch (error) {
    if (error instanceof AdminActionError) return adminReply({ error: error.message }, error.status);
    return adminReply({ error: 'The export could not be prepared.' }, 503);
  }
}
