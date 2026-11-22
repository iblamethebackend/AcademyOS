import type {ReactNode} from 'react';
import { WorkspaceHeader } from '../ui/application-shell';
import { Metrics } from '../ui/workspace-data';

type Props = {
  context: string;
  title: string;
  description: string;
  action?: ReactNode;
  stats: {label: string; value: string | number; note: string}[];
};

export function WorkspaceSummary({context,title,description,action,stats}: Props) {
  return <section className="app-summary" aria-label={context}>
    <WorkspaceHeader title={title} description={description} actions={action}/>
    <Metrics entries={stats}/>
  </section>;
}
