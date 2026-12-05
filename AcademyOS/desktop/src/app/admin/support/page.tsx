import { requireAdminPage } from '@/features/admin/server/auth';
import { listTenants, listTickets } from '@/features/admin/server/data';
import { SupportView } from '@/features/admin/components/support-view';

export const metadata = { title: 'Support · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string; school?: string }> }) {
  const admin = await requireAdminPage('/admin/support');
  const [{ new: create, school }, { tickets, admins }, tenants] = await Promise.all([searchParams, listTickets(admin), listTenants(admin)]);
  return <SupportView tickets={tickets} admins={admins.filter(item => item.status === 'active')} self={admin}
    tenants={tenants.map(row => ({ id: row.id, name: row.schoolName, owner: row.ownerEmail }))} startCreating={create === '1'} initialSchool={school ?? ''}/>;
}
