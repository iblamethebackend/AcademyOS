import { requireAdminPage } from '@/features/admin/server/auth';
import { listSubscriptions } from '@/features/admin/server/data';
import { SubscriptionsView } from '@/features/admin/components/subscriptions-view';

export const metadata = { title: 'Subscriptions · AcademyOS Console' };

export default async function Page() {
  const admin = await requireAdminPage('/admin/subscriptions');
  const { rows, plans } = await listSubscriptions(admin);
  return <SubscriptionsView rows={rows} plans={plans} role={admin.role}/>;
}
