'use client';

import { usePathname } from 'next/navigation';
import { Command } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApplicationShell, type NavigationSection } from '@/shared/ui/application-shell';
import { DemoSignOut } from '@/features/account/components/demo-session-gate';
import { roleLabels } from '../lib/permissions';
import type { AdminIdentity } from '../lib/types';
import { CommandPalette } from './command-palette';
import { AdminToastProvider } from './ui';

export const adminSections: NavigationSection[] = [
  { id: 'console', label: 'Console', icon: 'grid', links: [
    { id: 'overview', label: 'Overview', icon: 'grid', href: '/admin' },
    { id: 'tenants', label: 'Schools', icon: 'building', href: '/admin/tenants' },
  ] },
  { id: 'billing', label: 'Billing', icon: 'coins', links: [
    { id: 'plans', label: 'Plans', icon: 'card', href: '/admin/plans' },
    { id: 'subscriptions', label: 'Subscriptions', icon: 'coins', href: '/admin/subscriptions' },
    { id: 'invoices', label: 'Invoices', icon: 'file', href: '/admin/invoices' },
  ] },
  { id: 'product', label: 'Product', icon: 'spark', links: [
    { id: 'flags', label: 'Feature flags', icon: 'bolt', href: '/admin/flags' },
    { id: 'announcements', label: 'Announcements', icon: 'megaphone', href: '/admin/announcements' },
  ] },
  { id: 'people', label: 'People', icon: 'people', links: [
    { id: 'users', label: 'Users', icon: 'people', href: '/admin/users' },
    { id: 'team', label: 'Admin team', icon: 'shield', href: '/admin/team' },
  ] },
  { id: 'operations', label: 'Operations', icon: 'settings', links: [
    { id: 'support', label: 'Support', icon: 'chat', href: '/admin/support' },
    { id: 'audit', label: 'Audit log', icon: 'clock', href: '/admin/audit' },
    { id: 'system', label: 'System health', icon: 'chart', href: '/admin/system' },
  ] },
];

function activeFor(path: string) {
  const segment = path.replace(/^\/admin\/?/, '').split('/')[0];
  return segment || 'overview';
}

export function AdminShell({ admin, children }: { admin: AdminIdentity; children: ReactNode }) {
  const pathname = usePathname();
  const [palette, setPalette] = useState(false);
  return <AdminToastProvider>
    <ApplicationShell className="adm-shell" label="AcademyOS console" institution="AcademyOS Console" activeId={activeFor(pathname)}
      sections={adminSections} brandHref="/admin" contentId="admin-main"
      search={<button type="button" className="adm-palette-trigger" data-search-control="trigger" onClick={() => setPalette(true)}
        aria-haspopup="dialog" aria-label="Search schools and actions">
        <span>Search schools, accounts, actions</span><kbd><Command size={11} aria-hidden="true"/>K</kbd>
      </button>}
      actions={<div className="adm-identity">
        <span className="adm-role" data-role={admin.role}>{roleLabels[admin.role]}</span>
        <span className="adm-identity-email" title={admin.email}>{admin.email}</span>
        <DemoSignOut className="button small-button adm-signout"/>
      </div>}
      overlays={<CommandPalette open={palette} onClose={() => setPalette(false)} role={admin.role}/>}>
      {children}
    </ApplicationShell>
  </AdminToastProvider>;
}
