'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {
  backupOutcomes,outageFilters,type BackupCampus,type BackupJob,type ItNetworkBackupPage,type NetworkOutage,type OutageFilter,
} from '@/features/it/lib/it-network-backups';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {Metrics} from '@/shared/ui/workspace-data';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import {dateFormat} from '@/shared/lib/dates';

const endpoint='/api/staff/it/network-backups';
type View='outages'|'backups'|'runs';
type Editor=
  | {kind:'report'|'add_job';id:string}
  | {kind:'restore';id:string;outage:NetworkOutage}
  | {kind:'edit_job'|'record_run';id:string;job:BackupJob};

const editorTitles={
  report:'Report network outage',restore:'Mark network restored',
  add_job:'Add backup job',edit_job:'Edit backup job',record_run:'Record backup run',
};
const savedMessages={
  report:'Outage reported.',restore:'Outage marked restored.',
  add_job:'Backup job added.',edit_job:'Backup job updated.',record_run:'Backup run recorded.',
};

export function SchoolItNetworkBackups({workspaceId,campusId}:{workspaceId:string;campusId?:string}) {
  const [view,setView]=useState<View>('outages');
  const [filter,setFilter]=useState<OutageFilter>('open');
  const [page,setPage]=useState(0);
  const [job,setJob]=useState<BackupJob>();
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const params=new URLSearchParams({workspaceId,view,filter,page:String(page)});
  if (campusId) params.set('campus',campusId);
  if (view==='runs' && job) params.set('job',job.id);
  const {data,error,loading,reload}=useAcademicResource<ItNetworkBackupPage>(endpoint+'?'+params,true);
  const counts=data?.counts;
  const clock=data?dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:data.timezone}):null;

  useEffect(()=>{
    function refreshVisible() {if (!document.hidden) reload()}
    const timer=window.setInterval(refreshVisible,60_000);
    document.addEventListener('visibilitychange',refreshVisible);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refreshVisible);
    };
  },[reload]);

  function chooseView(next:View) {
    setView(next);setPage(0);setNotice('');
  }

  function campusName(id:string) {
    return data?.campuses.find(campus=>campus.id===id)?.name;
  }

  function time(value:string) {
    return <time dateTime={value}>{clock?.format(new Date(value))}</time>;
  }

  function openCreate() {
    if (view==='runs' && job) setEditor({kind:'record_run',id:crypto.randomUUID(),job});
    else setEditor({kind:view==='outages'?'report':'add_job',id:crypto.randomUUID()});
  }

  function saved() {
    if (!editor) return;
    if (editor.kind==='report' || editor.kind==='restore') {
      setFilter(editor.kind==='report'?'open':'restored');
      setPage(0);
    }
    if (editor.kind==='add_job' || editor.kind==='record_run') setPage(0);
    setNotice(savedMessages[editor.kind]);
    setEditor(undefined);
    reload();
  }

  const listLabel=view==='outages'?'Network outages':view==='backups'?'Backup jobs':'Backup runs';
  const emptyMessage=!data?.campuses.length?'Ask School Admin to assign you to a campus.'
    :page>0?'No more records on this page.'
    :view==='outages'?'No outages match this filter.':view==='backups'?'No backup jobs registered.':'No runs recorded for this job.';

  return <section className="arts-assets school-it-network-backups" id="it-network-backups" aria-labelledby="it-network-backups-title">
    <header className="arts-assets-heading">
      <h2 id="it-network-backups-title">Network and backups</h2>
      {data && data.campuses.length>0 && <button type="button" className="button primary" onClick={openCreate}>
        {view==='outages'?'Report outage':view==='backups'?'Add backup job':'Record backup run'}
      </button>}
    </header>
    <Metrics entries={[
      {label:'Open outages',value:counts?.openOutages??'—',note:'Reported and not yet resolved'},
      {label:'Failed backups',value:counts?.failedBackups??'—',note:'Jobs whose latest run failed'},
      {label:'Overdue backups',value:counts?.overdueBackups??'—',note:'Past the next due time'},
    ]}/>
    <nav className="arts-assets-tabs" aria-label="Network and backup views">
      <button type="button" className="button" aria-pressed={view==='outages'} onClick={()=>chooseView('outages')}>Network outages</button>
      <button type="button" className="button" aria-pressed={view!=='outages'} onClick={()=>chooseView('backups')}>Backup jobs</button>
    </nav>
    {view==='outages' && <div className="arts-assets-filters">
      <select aria-label="Outage status" value={filter} onChange={event=>{
        setFilter(event.target.value as OutageFilter);setPage(0);setNotice('');
      }}>
        {Object.entries(outageFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </div>}
    {view==='runs' && job && <header className="arts-assets-heading">
      <h3>{job.name} · Run history</h3>
      <button type="button" className="button" onClick={()=>chooseView('backups')}>Back to backup jobs</button>
    </header>}
    {notice && <p role="status" className="arts-assets-message">{notice}</p>}
    {loading && !data && <p role="status" className="arts-assets-message">Loading {listLabel.toLowerCase()}…</p>}
    {error && <p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button>
    </p>}
    {data && (data.records.length?<ul className="arts-assets-list" aria-label={listLabel}>
      {data.records.map(record=><li className="arts-asset-row school-it-row" key={record.id}>
        {'service' in record?<><div className="arts-asset-main">
          <h3>{record.service}</h3>
          <p>{campusName(record.campusId)} · Started {time(record.startedAt)}</p>
          <p className="school-it-note">{record.summary}</p>
          {record.restoredAt && <p className="school-it-note">Restored {time(record.restoredAt)} · {record.resolution}</p>}
        </div><div className="arts-asset-controls">
          <Badge tone={record.restoredAt?'sage':'rose'}>{record.restoredAt?'Restored':'Open outage'}</Badge>
          {!record.restoredAt && <button type="button" className="button" aria-label={'Mark restored '+record.service}
            onClick={()=>setEditor({kind:'restore',id:record.id,outage:record})}>Mark restored</button>}
        </div></>:'intervalHours' in record?<><div className="arts-asset-main">
          <h3>{record.name}</h3>
          <p>{campusName(record.campusId)} · Every {record.intervalHours} {record.intervalHours===1?'hour':'hours'}</p>
          <p>Last successful backup {record.lastSuccessAt?time(record.lastSuccessAt):'· No success recorded'}</p>
          <p>Next due {time(record.nextDueAt)}</p>
          {record.lastRunAt && record.lastOutcome==='failed' && <p>Last failure {time(record.lastRunAt)}</p>}
        </div><div className="arts-asset-controls">
          {record.lastOutcome==='failed' && <Badge tone="rose">Failed</Badge>}
          {record.overdue && <Badge tone="sand">Overdue</Badge>}
          {record.lastOutcome==='succeeded' && !record.overdue && <Badge tone="sage">Up to date</Badge>}
          <button type="button" className="button" aria-label={'Record run for '+record.name}
            onClick={()=>setEditor({kind:'record_run',id:crypto.randomUUID(),job:record})}>Record run</button>
          <button type="button" className="button" aria-label={'Run history for '+record.name} onClick={()=>{
            setJob(record);chooseView('runs');
          }}>Run history</button>
          <button type="button" className="button" aria-label={'Edit backup job '+record.name}
            onClick={()=>setEditor({kind:'edit_job',id:record.id,job:record})}>Edit</button>
        </div></>:<><div className="arts-asset-main">
          <h3>{time(record.finishedAt)}</h3>
          {record.note && <p className="school-it-note">{record.note}</p>}
        </div><Badge tone={record.outcome==='failed'?'rose':'sage'}>{backupOutcomes[record.outcome]}</Badge></>}
      </li>)}
    </ul>:<p className="arts-assets-message">{emptyMessage}</p>)}
    <Pagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editor && data && <InfrastructureEditor key={editor.id} workspaceId={workspaceId} editor={editor}
      campuses={data.campuses} onClose={()=>setEditor(undefined)} onSaved={saved}/>}
  </section>;
}

function InfrastructureEditor({workspaceId,editor,campuses,onClose,onSaved}:{
  workspaceId:string;editor:Editor;campuses:BackupCampus[];onClose:()=>void;onSaved:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useAcademicRequest();
  const creating=editor.kind==='report' || editor.kind==='add_job';
  const job='job' in editor?editor.job:undefined;
  const outage='outage' in editor?editor.outage:undefined;
  const contextCampus=campuses.find(campus=>campus.id===(job?.campusId??outage?.campusId));
  const showsTime=editor.kind==='report' || editor.kind==='record_run';

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=new FormData(event.currentTarget);
    const date=form.get('actualAt');
    const interval=form.get('intervalHours');
    setBusy(true);setError('');
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...Object.fromEntries(form),
        workspaceId,id:editor.id,action:editor.kind,jobId:job?.id,expectedRevision:job?.revision,
        actualAt:date?new Date(String(date)).toISOString():undefined,
        intervalHours:interval?Number(interval):undefined,
      })});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The status could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={editorTitles[editor.kind]} eyebrow="" className="arts-asset-editor school-it-editor"
    closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {creating?<Field label="Campus"><select name="campusId" required defaultValue={campuses.length===1?campuses[0].id:''}>
          <option value="">Choose a campus</option>
          {campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
        </select></Field>:<p className="arts-asset-context"><strong>{job?.name??outage?.service}</strong> {contextCampus?.name}</p>}
        {editor.kind==='report' && <>
          <Field label="Affected service"><input name="service" required maxLength={120}/></Field>
          <Field label="What happened?"><textarea name="summary" required maxLength={500} rows={3}/></Field>
        </>}
        {editor.kind==='restore' && <Field label="Resolution"><textarea name="resolution" required maxLength={500} rows={3}/></Field>}
        {(editor.kind==='add_job' || editor.kind==='edit_job') && <>
          <Field label="Backup job name"><input name="name" required maxLength={120} defaultValue={job?.name}/></Field>
          <Field label="Expected interval (hours)"><input name="intervalHours" type="number" min={1} max={8760}
            required defaultValue={job?.intervalHours??24}/></Field>
        </>}
        {editor.kind==='record_run' && <Field label="Result"><select name="outcome" required defaultValue="">
          <option value="">Choose a result</option>
          {Object.entries(backupOutcomes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>}
        {showsTime && <Field label={editor.kind==='report'?'Started at (optional)':'Finished at (optional)'}
          hint="Use your device’s local time. Leave blank to use the current time.">
          <input type="datetime-local" name="actualAt"/>
        </Field>}
        {editor.kind==='record_run' && <Field label="Note (optional)"><textarea name="note" maxLength={500} rows={3}/></Field>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':'Save'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
