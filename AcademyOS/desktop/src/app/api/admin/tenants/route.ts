import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { listTenants } from '@/features/admin/server/data';

export async function GET(request: NextRequest) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  try { return adminReply({ tenants: await listTenants(guard.admin) }); }
  catch { return adminReply({ error: 'Schools could not be loaded.' }, 503); }
}
