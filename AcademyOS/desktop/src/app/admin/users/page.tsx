import { requireAdminPage } from '@/features/admin/server/auth';
import { searchUsers } from '@/features/admin/server/data';
import { UsersView } from '@/features/admin/components/users-view';

export const metadata = { title: 'Users · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const admin = await requireAdminPage('/admin/users');
  const query = ((await searchParams).q ?? '').trim().slice(0, 120);
  // An empty search lists the most recently active accounts.
  const users = await searchUsers(admin, query);
  return <UsersView users={users} query={query} role={admin.role} selfId={admin.userId}/>;
}
