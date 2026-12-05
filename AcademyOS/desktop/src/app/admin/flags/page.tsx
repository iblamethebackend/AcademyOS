import { requireAdminPage } from '@/features/admin/server/auth';
import { listFlags, listPlans } from '@/features/admin/server/data';
import { FlagsView } from '@/features/admin/components/flags-view';

export const metadata = { title: 'Feature flags · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const admin = await requireAdminPage('/admin/flags');
  const [{ new: create }, flags, plans] = await Promise.all([searchParams, listFlags(admin), listPlans(admin)]);
  return <FlagsView flags={flags} plans={plans} role={admin.role} startCreating={create === '1'}/>;
}
