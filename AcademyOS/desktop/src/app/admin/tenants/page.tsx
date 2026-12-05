import { requireAdminPage } from '@/features/admin/server/auth';
import { listPlans, listTenants } from '@/features/admin/server/data';
import { TenantsView } from '@/features/admin/components/tenants-view';

export const metadata = { title: 'Schools · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; plan?: string; q?: string }> }) {
  const admin = await requireAdminPage('/admin/tenants');
  const [{ status, plan, q }, tenants, plans] = await Promise.all([searchParams, listTenants(admin), listPlans(admin)]);
  return <TenantsView tenants={tenants} plans={plans} initial={{ status: status ?? '', plan: plan ?? '', q: q ?? '' }}/>;
}
