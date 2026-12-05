import { requireAdminPage } from '@/features/admin/server/auth';
import { listAdmins } from '@/features/admin/server/data';
import { TeamView } from '@/features/admin/components/team-view';

export const metadata = { title: 'Admin team · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const admin = await requireAdminPage('/admin/team');
  const [{ new: create }, admins] = await Promise.all([searchParams, listAdmins(admin)]);
  return <TeamView admins={admins} self={admin} startInviting={create === '1'}/>;
}
