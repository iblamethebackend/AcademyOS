import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { listAudit } from '@/features/admin/server/data';

export async function GET(request: NextRequest) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  const params = request.nextUrl.searchParams;
  try {
    return adminReply(await listAudit(guard.admin, {
      action: params.get('action') ?? undefined, actor: params.get('actor') ?? undefined, workspace: params.get('workspace') ?? undefined,
      target: params.get('target') ?? undefined, from: params.get('from') ?? undefined, to: params.get('to') ?? undefined,
      page: Number(params.get('page') ?? 0) || 0,
    }));
  } catch { return adminReply({ error: 'The audit log could not be loaded.' }, 503); }
}
