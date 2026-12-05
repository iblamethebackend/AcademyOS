import { requireAdminPage } from '@/features/admin/server/auth';
import { listAnnouncements, listPlans, listTenants } from '@/features/admin/server/data';
import { AnnouncementsView } from '@/features/admin/components/announcements-view';

export const metadata = { title: 'Announcements · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const admin = await requireAdminPage('/admin/announcements');
  const [{ new: create }, announcements, plans, tenants] = await Promise.all([searchParams, listAnnouncements(admin), listPlans(admin), listTenants(admin)]);
  return <AnnouncementsView announcements={announcements} plans={plans.map(plan => ({ id: plan.id, name: plan.name }))}
    tenants={tenants.map(row => ({ id: row.id, name: row.schoolName }))} role={admin.role} startCreating={create === '1'}/>;
}
