'use client';

import {useState} from 'react';
import {performanceStatuses,type ParticipationClass,type ParticipationPreview,type TeacherPerformancePage} from '@/features/arts/lib/arts-performances';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {TeacherPanel} from '@/features/teacher/components/teacher-ui';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './arts-participation.css';

const staffEndpoint='/api/staff/performing-arts/participation';

function ClassLists({classes}:{classes:ParticipationClass[]}) {
  return <ul className="arts-participation-classes">
    {classes.map(group=><li key={group.id}>
      <strong>{group.name}</strong>
      <ul className="arts-participation-names">
        {group.students.map((student,index)=><li key={index}>{student}</li>)}
      </ul>
    </li>)}
  </ul>;
}

function ParticipationError({message,retry}:{message:string;retry:()=>void}) {
  return <p role="alert" className="error">{message} <button className="text-button" type="button" onClick={retry}>Refresh list</button></p>;
}

export function StaffParticipation({workspaceId,performanceId,cancelled}:{
  workspaceId:string;performanceId:string;cancelled:boolean;
}) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const resource=useAcademicResource<ParticipationPreview>(staffEndpoint+'?'+new URLSearchParams({
    workspaceId,performance:performanceId,
  }),true);
  const preview=resource.data;

  async function change(action:'publish'|'withdraw') {
    if (!preview || busy) return;
    setBusy(true);setError('');setMessage('');
    try {
      await academicRequest(staffEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,performanceId,action,revision:preview.revision,token:preview.token,
      })});
      setMessage(action==='withdraw'?'Participation list withdrawn.':'Participation list shared with class teachers.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The participation list could not be updated.');
    } finally {setBusy(false)}
  }

  function refresh() {
    setError('');setMessage('');resource.reload();
  }

  return <section className="arts-participation-staff" aria-labelledby="arts-participation-title">
    <div className="arts-assets-heading">
      <h5 id="arts-participation-title">Class teacher participation</h5>
      {preview?.active && <Badge tone="sage">Shared</Badge>}
    </div>
    {resource.loading && !preview&&<AppLoading label="Loading participation preview…"/>}
    {resource.error && <ParticipationError message={resource.error} retry={refresh}/>}
    {error && <ParticipationError message={error} retry={refresh}/>}
    <AppToast message={message||undefined}/>
    {preview && <>
      {preview.count>0 ? <details className="arts-participation-preview">
        <summary>Preview {preview.count} {preview.count===1?'student':'students'} across {preview.classes.length} {preview.classes.length===1?'class':'classes'}</summary>
        <ClassLists classes={preview.classes}/>
      </details> : <p>Link an active ensemble with students assigned to a class teacher to build the list.</p>}
      {preview.changed && <p>Participants have changed since the last share. Review the preview before updating the list.</p>}
      <p>Class teachers see the list for their own classes in My classes.</p>
      <div className="arts-participation-actions">
        <button className="button" type="button" disabled={busy||resource.loading||!!resource.error||!preview.count||cancelled||(preview.active&&!preview.changed)}
          onClick={()=>change('publish')}>{preview.active?'Update shared list':'Share with class teachers'}</button>
        {preview.active && <button className="text-button" type="button" disabled={busy||resource.loading}
          onClick={()=>change('withdraw')}>Withdraw list</button>}
        <button className="text-button" type="button" disabled={busy||resource.loading} onClick={refresh}>Refresh preview</button>
      </div>
    </>}
  </section>;
}

export function TeacherParticipation({workspaceId}:{workspaceId:string}) {
  const [page,setPage]=useState(0);
  const resource=useAcademicResource<TeacherPerformancePage>('/api/teacher/performance-participation?'+new URLSearchParams({
    workspaceId,page:String(page),
  }),true);

  return <section aria-label="Performance participation">
    <TeacherPanel title="Performance participation" description="Lists shared with you for your classes">
      <div className="tr-panel-body">
        {resource.error && <ParticipationError message={resource.error} retry={resource.reload}/>}
        {resource.loading && !resource.data&&<AppLoading label="Loading shared lists…"/>}
        {resource.data && (resource.data.records.length ? <ul className="arts-participation-events">
          {resource.data.records.map(event=><li key={event.id}>
            <div className="arts-participation-event">
              <div><h3>{event.title}</h3>
                <p>{dateLabel(event.date,{day:'numeric',month:'short',year:'numeric'})} · {event.startsAt}–{event.endsAt} · {event.venue}</p>
              </div>
              {event.status!=='planned' && <Badge tone="neutral">{performanceStatuses[event.status]}</Badge>}
            </div>
            <ClassLists classes={event.classes}/>
          </li>)}
        </ul> : <p>No performance participation lists have been shared with your classes.</p>)}
        {(page>0||resource.data?.hasMore) && <div className="arts-participation-actions">
          <button type="button" className="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
          <span>Page {page+1}</span>
          <button type="button" className="button" disabled={!resource.data?.hasMore||resource.loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
        </div>}
      </div>
    </TeacherPanel>
  </section>;
}
