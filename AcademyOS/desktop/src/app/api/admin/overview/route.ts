import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { overview } from '@/features/admin/server/data';

export async function GET(request: NextRequest) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  try { return adminReply(await overview(guard.admin)); }
  catch { return adminReply({ error: 'The overview could not be loaded.' }, 503); }
}
