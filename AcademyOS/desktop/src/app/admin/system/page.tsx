import { requireAdminPage } from '@/features/admin/server/auth';
import { systemHealth } from '@/features/admin/server/data';
import { SystemView } from '@/features/admin/components/system-view';

export const metadata = { title: 'System health · AcademyOS Console' };

export default async function Page() {
  const admin = await requireAdminPage('/admin/system');
  return <SystemView health={await systemHealth(admin)}/>;
}
