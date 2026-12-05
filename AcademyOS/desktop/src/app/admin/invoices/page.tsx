import { requireAdminPage } from '@/features/admin/server/auth';
import { listInvoices, listTenants } from '@/features/admin/server/data';
import { InvoicesView } from '@/features/admin/components/invoices-view';

export const metadata = { title: 'Invoices · AcademyOS Console' };

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; new?: string; school?: string }> }) {
  const admin = await requireAdminPage('/admin/invoices');
  const [{ status, new: create, school }, invoices, tenants] = await Promise.all([searchParams, listInvoices(admin), listTenants(admin)]);
  return <InvoicesView invoices={invoices} tenants={tenants.map(row => ({ id: row.id, name: row.schoolName, planName: row.planName }))}
    role={admin.role} initialStatus={status ?? ''} startCreating={create === '1'} initialSchool={school ?? ''}/>;
}
