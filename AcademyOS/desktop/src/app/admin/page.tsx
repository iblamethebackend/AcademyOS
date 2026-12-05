import { requireAdminPage } from '@/features/admin/server/auth';
import { overview } from '@/features/admin/server/data';
import { OverviewView } from '@/features/admin/components/overview-view';

export const metadata = { title: 'Overview · AcademyOS Console' };

export default async function Page() {
  const admin = await requireAdminPage('/admin');
  return <OverviewView data={await overview(admin)}/>;
}
