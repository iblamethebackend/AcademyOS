import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/features/admin/server/auth';
import { invoiceDetail } from '@/features/admin/server/data';
import { InvoiceDetailView } from '@/features/admin/components/invoice-detail-view';

export const metadata = { title: 'Invoice · AcademyOS Console' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdminPage('/admin/invoices/' + id);
  const detail = await invoiceDetail(admin, id);
  if (!detail) notFound();
  return <InvoiceDetailView detail={detail} role={admin.role}/>;
}
