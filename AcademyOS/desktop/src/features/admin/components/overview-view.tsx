'use client';

import Link from 'next/link';
import { AlertTriangle, Building2, CheckCircle2 } from 'lucide-react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, AppSection, InsetList, InsetRow, SummaryStrip } from '@/components/ui/workspace-data';
import type { overview } from '../server/data';
import { formatCount, formatINR, formatINRCompact, tenantStatusMeta } from '../lib/format';
import { ColumnChart, TrendChart } from './charts';
import { Ago, Badge, Monogram } from './ui';

type Data = Awaited<ReturnType<typeof overview>>;

export function OverviewView({ data }: { data: Data }) {
  const paying = data.counts.active + data.counts.past_due;
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const revenueTotal = data.revenue.reduce((sum, point) => sum + point.amount, 0);
  return <div className="adm-page">
    <WorkspaceHeader title="Overview" description={'Every school on AcademyOS, ' + today + '.'}
      actions={<Link className="button" href="/admin/tenants">Open schools</Link>}/>

    <section className="adm-hero" aria-labelledby="adm-mrr-label">
      <div className="adm-hero-figure">
        <span id="adm-mrr-label">Monthly recurring revenue</span>
        <strong>{formatINR(data.mrr)}</strong>
        <dl className="adm-hero-facts">
          <div><dt>Annual run rate</dt><dd>{formatINRCompact(data.arr)}</dd></div>
          <div><dt>Paying schools</dt><dd>{formatCount(paying)}</dd></div>
          <div><dt>Outstanding</dt><dd>{formatINRCompact(data.due.amount + data.overdue.amount)}</dd></div>
        </dl>
      </div>
      <div className="adm-hero-chart">
        <div className="adm-chart-head"><h2>Payments received</h2><span>{formatINR(revenueTotal)} in 12 months</span></div>
        <ColumnChart points={data.revenue.map(point => ({ label: point.month, value: point.amount }))}
          format={value => formatINR(value)} tick={formatINRCompact} caption="Payments received by month, last 12 months" height={188}/>
      </div>
    </section>

    <SummaryStrip label="Schools" entries={[
      { label: 'Schools', value: formatCount(data.counts.total), note: data.addedThisMonth + ' added this month', href: '/admin/tenants' },
      { label: 'Active', value: formatCount(data.counts.active), tone: 'good', href: '/admin/tenants?status=active' },
      { label: 'On trial', value: formatCount(data.counts.trialing), href: '/admin/tenants?status=trialing' },
      { label: 'Suspended', value: formatCount(data.counts.suspended), tone: data.counts.suspended ? 'critical' : undefined, href: '/admin/tenants?status=suspended' },
      { label: 'Active users', value: formatCount(data.active7d), note: formatCount(data.active30d) + ' in 30 days', href: '/admin/users' },
      { label: 'Invoices overdue', value: formatCount(data.overdue.count), note: data.due.count + ' due, ' + formatINRCompact(data.overdue.amount) + ' late',
        tone: data.overdue.count ? 'critical' : undefined, href: '/admin/invoices?status=overdue' },
    ]}/>

    <div className="adm-grid-wide">
      <AppSection title="Schools over time" description={formatCount(data.staff) + ' staff and ' + formatCount(data.students) + ' students across every school.'}>
        <TrendChart points={data.growth.map(point => ({ label: point.month, value: point.total }))}
          format={value => formatCount(value) + (value === 1 ? ' school' : ' schools')} tick={value => formatCount(Math.round(value))}
          caption="Total schools at the end of each month, last 12 months"/>
      </AppSection>
      <AppSection title="Needs attention" description="Trials ending, late invoices and quiet schools.">
        {data.risk.length ? <InsetList label="Schools needing attention">{data.risk.map(({ tenant, reasons }) =>
          <InsetRow key={tenant.id} href={'/admin/tenants/' + tenant.id}
            icon={reasons.some(reason => reason.tone === 'critical') ? <AlertTriangle size={16}/> : <Building2 size={16}/>}
            title={tenant.schoolName} detail={reasons.map(reason => reason.label).join(', ')}/>)}
        </InsetList> : <AppEmpty icon={CheckCircle2} title="Nothing needs attention" compact>Every school is paid up and active.</AppEmpty>}
      </AppSection>
    </div>

    <AppSection title="Recent signups" actions={<Link className="text-button" href="/admin/tenants?sort=created">All schools</Link>}>
      {data.recent.length ? <ul className="adm-signups">{data.recent.map(tenant => <li key={tenant.id}>
        <Link href={'/admin/tenants/' + tenant.id}>
          <Monogram name={tenant.schoolName}/>
          <span className="adm-signup-name"><strong>{tenant.schoolName}</strong><small>{tenant.ownerEmail}</small></span>
          <span className="adm-signup-meta"><Badge tone={tenantStatusMeta[tenant.status].tone}>{tenantStatusMeta[tenant.status].label}</Badge>
            <small><Ago value={tenant.createdAt} prefix="Joined "/></small></span>
        </Link>
      </li>)}</ul> : <AppEmpty title="No schools yet" compact>New schools appear here as soon as they register.</AppEmpty>}
    </AppSection>
  </div>;
}
