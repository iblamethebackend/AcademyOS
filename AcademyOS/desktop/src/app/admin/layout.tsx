import type { ReactNode } from 'react';
import { requireAdminPage } from '@/features/admin/server/auth';
import { AdminShell } from '@/features/admin/components/admin-shell';
import '@/features/admin/components/admin.css';

export const metadata = { title: 'Console · AcademyOS', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

// The operator console. Every page and API route re-checks platform admin access on the server;
// this layout only decides whether the shell renders at all.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdminPage();
  return <AdminShell admin={admin}>{children}</AdminShell>;
}
