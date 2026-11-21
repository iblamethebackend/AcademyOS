import type {ReactNode} from 'react';
import './workspace-summary.css';

type Props = {
  context: string;
  title: string;
  description: string;
  action?: ReactNode;
  stats: {label: string; value: string | number; note: string}[];
};

export function WorkspaceSummary({context,title,description,action,stats}: Props) {
  return <section className="rw-summary"><header><div><small>{context}</small><h1>{title}</h1><p>{description}</p></div>{action}</header>
    <dl>{stats.map(stat=><div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd><small>{stat.note}</small></div>)}</dl>
  </section>;
}
