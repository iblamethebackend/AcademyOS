import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/features/admin/server/auth';
import { ticketDetail } from '@/features/admin/server/data';
import { TicketView } from '@/features/admin/components/ticket-view';

export const metadata = { title: 'Ticket · AcademyOS Console' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdminPage('/admin/support/' + id);
  const detail = await ticketDetail(admin, id);
  if (!detail) notFound();
  return <TicketView detail={detail} role={admin.role}/>;
}
