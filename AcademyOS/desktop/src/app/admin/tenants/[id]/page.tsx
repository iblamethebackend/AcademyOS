import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/features/admin/server/auth';
import { tenantDetail } from '@/features/admin/server/data';
import { TenantDetailView } from '@/features/admin/components/tenant-detail-view';

export const metadata = { title: 'School · AcademyOS Console' };
const tabs = ['overview', 'people', 'billing', 'features', 'notes', 'activity'] as const;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const admin = await requireAdminPage('/admin/tenants/' + id);
  const [{ tab }, detail] = await Promise.all([searchParams, tenantDetail(admin, id)]);
  if (!detail) notFound();
  const current = (tabs as readonly string[]).includes(tab ?? '') ? tab as (typeof tabs)[number] : 'overview';
  return <TenantDetailView detail={detail} tab={current} role={admin.role}/>;
}
