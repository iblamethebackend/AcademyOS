import { requireAdminPage } from '@/features/admin/server/auth';
import { listAudit, listTenants } from '@/features/admin/server/data';
import { AuditView } from '@/features/admin/components/audit-view';

export const metadata = { title: 'Audit log · AcademyOS Console' };

type Search = { action?: string; actor?: string; workspace?: string; from?: string; to?: string; page?: string };

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requireAdminPage('/admin/audit');
  const params = await searchParams;
  const filter = { action: params.action ?? '', actor: params.actor ?? '', workspace: params.workspace ?? '', from: params.from ?? '', to: params.to ?? '' };
  const [log, tenants] = await Promise.all([listAudit(admin, { ...filter, page: Number(params.page ?? 0) || 0 }), listTenants(admin)]);
  return <AuditView log={log} filter={filter} tenants={tenants.map(row => ({ id: row.id, name: row.schoolName }))}/>;
}
