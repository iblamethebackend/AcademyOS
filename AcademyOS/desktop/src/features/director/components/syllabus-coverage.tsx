'use client';

import type {SyllabusCoverage} from '@/features/academics/lib/lesson-planner';
import {BookOpen} from 'lucide-react';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {Card,DataTable,EmptyState} from '@/shared/ui/workspace-surface';

export function DirectorSyllabusCoverage({workspaceId,campusId}:{workspaceId:string;campusId:string}) {
  const resource = useAcademicResource<{year:string|null;rows:SyllabusCoverage[]}>('/api/staff/syllabus-coverage?'+new URLSearchParams({workspaceId}),true);
  const rows = resource.data?.rows.filter(row=>!campusId||row.campusId===campusId)??[];
  return <Card title="Syllabus coverage" action={resource.data?.year&&<small>{resource.data.year}</small>}>
    {resource.loading&&!resource.data && <p role="status">Loading syllabus coverage…</p>}
    {resource.error && <><p role="alert">{resource.error}</p><button type="button" className="director-button" onClick={resource.reload}>Retry</button></>}
    {resource.data && (rows.length ? <>
      <DataTable label="Syllabus coverage by teacher and class" headers={['Teacher','Class','Subject','Topics covered']}>
        {rows.map(row=><tr key={JSON.stringify([row.teacherId,row.classId,row.subject])}>
          <th scope="row">{row.teacher}</th><td>{row.className}</td><td>{row.subject}</td><td>{row.covered} of {row.total}</td>
        </tr>)}
      </DataTable>
      <p className="director-table-note">Counts reflect topics recorded by each teacher for this academic year.</p>
    </> : <EmptyState icon={BookOpen}
      title={resource.data.year?'No syllabus topics recorded':'Academic year dates are missing'}>
      {resource.data.year?'Coverage appears when teachers add syllabus topics in this view.':'Ask School Admin to set the academic year dates.'}
    </EmptyState>)}
  </Card>;
}
