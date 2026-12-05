'use client';

import { CheckCircle2 } from 'lucide-react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, AppSection, SummaryStrip } from '@/components/ui/workspace-data';
import type { systemHealth } from '../server/data';
import { formatCount, formatDate } from '../lib/format';
import { Badge, KeyValues } from './ui';

type Health = Awaited<ReturnType<typeof systemHealth>>;

function bytes(value: number) {
  if (value >= 1e9) return (value / 1e9).toFixed(2) + ' GB';
  if (value >= 1e6) return (value / 1e6).toFixed(1) + ' MB';
  if (value >= 1e3) return Math.round(value / 1e3) + ' KB';
  return value + ' B';
}

export function SystemView({ health }: { health: Health }) {
  const { stats } = health;
  const largest = Math.max(1, ...stats.tables.map(table => table.bytes));
  return <div className="adm-page">
    <WorkspaceHeader title="System health" description={'Database, sign-up protection and background work, checked ' + formatDate(new Date().toISOString(), true) + '.'}/>
    <SummaryStrip label="System" entries={[
      { label: 'Database', value: bytes(stats.database_bytes), note: formatCount(stats.table_count) + ' tables' },
      { label: 'Query latency', value: health.latency + ' ms', tone: health.latency > 800 ? 'warning' : 'good', note: 'Stats round trip' },
      { label: 'Active sessions', value: formatCount(stats.sessions.active), note: formatCount(stats.sessions.expired_7d) + ' expired this week' },
      { label: 'Overdue invoices', value: formatCount(health.overdueInvoices), tone: health.overdueInvoices ? 'warning' : undefined, href: '/admin/invoices?status=overdue' },
    ]}/>
    <div className="adm-grid-wide">
      <AppSection title="Largest tables" description="Estimated rows and total size on disk, including indexes.">
        <ul className="adm-bars">{stats.tables.map(table => <li key={table.name}>
          <span className="adm-mono">{table.name.replace(/^academyos_/, '')}</span>
          <span className="adm-bar-track" aria-hidden="true"><i style={{ width: Math.max(2, table.bytes / largest * 100) + '%' }}/></span>
          <span className="adm-bar-value">{bytes(table.bytes)}<small>{formatCount(table.rows)} rows</small></span>
        </li>)}</ul>
      </AppSection>
      <div className="adm-stack">
        <AppSection title="Sign-up protection" description="Rate limits on verification emails and account creation.">
          <KeyValues items={[
            ['Verification emails (24 h)', formatCount(stats.signup_verification.sends_24h)],
            ['Verification attempts (24 h)', formatCount(stats.signup_verification.attempts_24h)],
            ['Sends in flight', formatCount(stats.signup_verification.in_flight)],
            ['Sign-up attempts (24 h)', formatCount(stats.account_signups.attempts_24h)],
            ['Invite code lockouts', stats.invite_lockouts ? <Badge key="l" tone="warning">{stats.invite_lockouts} locked</Badge> : 'None'],
          ]}/>
        </AppSection>
        <AppSection title="Background work">
          <KeyValues items={[
            ['Scheduled jobs', stats.cron_installed ? 'pg_cron installed' : 'None scheduled'],
            ['Overdue invoice check', 'Computed live on every read'],
            ['Session expiry', 'Enforced on each request after 3 days idle'],
          ]}/>
        </AppSection>
        <AppSection title="Recent errors" description="Invitation emails that failed to send.">
          {health.failedDeliveries.length ? <ul className="adm-feed">{health.failedDeliveries.map(item => <li key={item.id}>
            <strong>Invitation not delivered</strong><span>{item.email}</span><time dateTime={item.created_at}>{formatDate(item.created_at)}</time></li>)}</ul>
            : <AppEmpty compact icon={CheckCircle2} title="No recent errors">Every invitation email was handed to the mail provider.</AppEmpty>}
        </AppSection>
        <AppSection title="Build">
          <KeyValues items={[['App version', <span key="v" className="adm-mono">{health.version}</span>], ['Environment', health.environment],
            ['Runtime', 'Node ' + health.node], ['Database', 'Postgres ' + stats.postgres_version.split(' ')[0]], ['Supabase project', <span key="p" className="adm-mono">{health.supabaseHost}</span>]]}/>
        </AppSection>
      </div>
    </div>
  </div>;
}
