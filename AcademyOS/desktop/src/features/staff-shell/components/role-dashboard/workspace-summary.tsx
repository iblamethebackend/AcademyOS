import type {ReactNode} from 'react';
import { WorkspaceHeader } from '@/shared/ui/application-shell';
import { SummaryStrip, type MetricTone } from '@/shared/ui/workspace-data';

type Props = {
  context: string;
  title: string;
  description: string;
  action?: ReactNode;
  stats: {label: string; value: string | number; note: string; href?: string; tone?: MetricTone}[];
};

export function WorkspaceSummary({context,title,description,action,stats}: Props) {
  return <section className="app-summary" aria-label={context}>
    <WorkspaceHeader title={title} description={description} actions={action}/>
    <SummaryStrip entries={stats}/>
  </section>;
}
