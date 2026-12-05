import Link from 'next/link';
import {ArrowUpRight,type LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';
import './workspace-surface.css';

export type StatusTone = 'neutral'|'good'|'warning'|'critical';

export function PageHeader({title,description,actions,headingLevel=1}:{
  title:string;
  description?:ReactNode;
  actions?:ReactNode;
  headingLevel?:1|2;
}) {
  const Heading = headingLevel===2?'h2':'h1';
  return <header className="surface-page-header">
    <div><Heading>{title}</Heading>{description&&<p>{description}</p>}</div>
    {actions&&<div className="surface-page-actions">{actions}</div>}
  </header>;
}

export function Card({title,action,tone='neutral',children}:{
  title:string;
  action?:ReactNode;
  tone?:StatusTone;
  children:ReactNode;
}) {
  return <section className="surface-card">
    <header className="surface-card-header" data-tone={tone}><h2>{title}</h2>{action}</header>
    <div className="surface-card-body">{children}</div>
  </section>;
}

export function StatTile({href,icon:Icon,label,value,hint,status,tone='neutral'}:{
  href:string;
  icon:LucideIcon;
  label:string;
  value:ReactNode;
  hint:string;
  status:string;
  tone?:StatusTone;
}) {
  return <Link href={href} className="surface-stat-tile" data-tone={tone}>
    <span className="surface-stat-icon"><Icon size={20} aria-hidden="true"/></span>
    <span className="surface-stat-value">{value}</span>
    <strong>{label}</strong>
    <span className="surface-stat-hint">{hint}</span>
    <StatusChip tone={tone}>{status}</StatusChip>
    <ArrowUpRight className="surface-stat-arrow" size={16} aria-hidden="true"/>
  </Link>;
}

export function StatusChip({tone='neutral',title,children}:{tone?:StatusTone;title?:string;children:ReactNode}) {
  return <span className="surface-status" data-tone={tone} title={title}>{children}</span>;
}

export function DataTable({label,headers,children}:{label:string;headers:string[];children:ReactNode}) {
  return <div className="surface-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="surface-table" aria-label={label}>
      <thead><tr>{headers.map(header=><th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function EmptyState({icon:Icon,title,children,action}:{
  icon:LucideIcon;
  title:string;
  children:ReactNode;
  action?:ReactNode;
}) {
  return <div className="surface-empty">
    <span className="surface-empty-icon"><Icon size={20} aria-hidden="true"/></span>
    <div><strong>{title}</strong><p>{children}</p>{action}</div>
  </div>;
}
