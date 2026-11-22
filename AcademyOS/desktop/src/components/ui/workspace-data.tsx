import type { ReactNode } from 'react';
import { DashIcon as Icon } from '../dashboard-icons';

export type Metric = { label: string; value: string | number; note?: string; icon?: string };

export function Metrics({ entries }: { entries: Metric[] }) {
  return <dl className="app-metrics">{entries.map(entry => <div key={entry.label}>
    {entry.icon && <span className="app-metric-icon"><Icon name={entry.icon} size={18}/></span>}
    <div><dt>{entry.label}</dt><dd>{entry.value}</dd>{entry.note && <small>{entry.note}</small>}</div>
  </div>)}</dl>;
}

export function DataPanel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="app-data-panel"><header><h2>{title}</h2>{action}</header>{children}</section>;
}
