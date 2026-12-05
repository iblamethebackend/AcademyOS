import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { searchUsers } from '@/features/admin/server/data';

export async function GET(request: NextRequest) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim();
  if (query.length < 2) return adminReply({ users: [] });
  try { return adminReply({ users: await searchUsers(guard.admin, query) }); }
  catch { return adminReply({ error: 'Account search is temporarily unavailable.' }, 503); }
}
