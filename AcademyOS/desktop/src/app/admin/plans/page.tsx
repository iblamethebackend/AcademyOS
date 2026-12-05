import { requireAdminPage } from '@/features/admin/server/auth';
import { listFlags, listPlans } from '@/features/admin/server/data';
import { PlansView } from '@/features/admin/components/plans-view';

export const metadata = { title: 'Plans · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const admin = await requireAdminPage('/admin/plans');
  const [{ new: create }, plans, flags] = await Promise.all([searchParams, listPlans(admin), listFlags(admin)]);
  return <PlansView plans={plans} flags={flags} role={admin.role} startCreating={create === '1'}/>;
}
