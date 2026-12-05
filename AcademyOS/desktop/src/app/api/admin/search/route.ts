import type { NextRequest } from 'next/server';
import { adminApi, adminReply } from '@/features/admin/server/auth';
import { paletteIndex, searchUsers } from '@/features/admin/server/data';

// Command palette lookups: schools always, accounts once the query looks specific enough.
export async function GET(request: NextRequest) {
  const guard = await adminApi(request);
  if (guard.response) return guard.response;
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  try {
    const tenants = await paletteIndex(guard.admin);
    const lower = query.toLowerCase();
    const schools = (lower ? tenants.filter(row => [row.name, row.slug, row.owner].some(value => value.toLowerCase().includes(lower))) : tenants).slice(0, 8);
    const users = query.length >= 3 ? (await searchUsers(guard.admin, query)).slice(0, 6).map(user => ({ id: user.userId, email: user.email, name: user.name })) : [];
    return adminReply({ schools, users });
  } catch {
    return adminReply({ error: 'Search is temporarily unavailable.' }, 503);
  }
}
