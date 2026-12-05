'use client';

import { Building2 } from 'lucide-react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty } from '@/components/ui/workspace-data';
import { formatCount, formatDate, relativeTime, tenantStatusMeta } from '../lib/format';
import type { Plan, TenantRow } from '../lib/types';
import { Badge, DataTable, Monogram, type Column } from './ui';

export function TenantsView({ tenants, plans, initial }: { tenants: TenantRow[]; plans: Plan[]; initial: { status: string; plan: string; q: string } }) {
  const columns: Column<TenantRow>[] = [
    { key: 'school', label: 'School', primary: true, sort: row => row.schoolName.toLowerCase(), render: row => <span className="adm-cell-school">
      <Monogram name={row.schoolName}/><span><strong>{row.schoolName}</strong><small>{row.ownerEmail || row.slug}</small></span></span> },
    { key: 'plan', label: 'Plan', sort: row => row.planName ?? '', render: row => row.planName ?? <span className="adm-muted">None</span> },
    { key: 'status', label: 'Status', sort: row => row.status, render: row => <Badge tone={tenantStatusMeta[row.status].tone}>{tenantStatusMeta[row.status].label}</Badge> },
    { key: 'campuses', label: 'Campuses', align: 'end', sort: row => row.campuses, render: row => formatCount(row.campuses) },
    { key: 'staff', label: 'Staff', align: 'end', sort: row => row.staff, render: row => formatCount(row.staff) },
    { key: 'students', label: 'Students', align: 'end', sort: row => row.students, render: row => formatCount(row.students) },
    { key: 'active', label: 'Last active', sort: row => row.lastActiveAt ? new Date(row.lastActiveAt).getTime() : null, render: row => <span title={formatDate(row.lastActiveAt, true)}>{relativeTime(row.lastActiveAt)}</span> },
    { key: 'created', label: 'Created', sort: row => new Date(row.createdAt).getTime(), render: row => formatDate(row.createdAt) },
  ];
  return <div className="adm-page">
    <WorkspaceHeader title="Schools" description={formatCount(tenants.length) + ' tenants. Open one for its plan, usage, people and history.'}/>
    <DataTable label="Schools" rows={tenants} columns={columns} rowKey={row => row.id} rowHref={row => '/admin/tenants/' + row.id}
      search={row => [row.schoolName, row.slug, row.ownerEmail, row.ownerName].join(' ')} searchLabel="Search schools or owners"
      initialQuery={initial.q} initialFilters={{ status: initial.status, plan: initial.plan }}
      defaultSort={{ key: 'created', dir: 'desc' }}
      filters={[
        { id: 'status', label: 'Any status', options: Object.entries(tenantStatusMeta).map(([value, meta]) => ({ value, label: meta.label })), test: (row, value) => row.status === value },
        { id: 'plan', label: 'Any plan', options: [...plans.map(plan => ({ value: plan.id, label: plan.name })), { value: 'none', label: 'No plan' }],
          test: (row, value) => value === 'none' ? !row.planId : row.planId === value },
      ]}
      empty={<AppEmpty icon={Building2} title="No schools yet">Schools appear here as soon as an owner registers one.</AppEmpty>}/>
  </div>;
}
