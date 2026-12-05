'use client';

import {useState,type FormEvent} from 'react';
import type {DirectorMarks as MarksOverview,MarksTarget,MarksWindow,MarksWindowInput} from '@/features/academics/lib/gradebook';
import {marksDateRange} from '@/features/teacher/lib/model';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/academics/styles/gradebook.css';
import {AppEmpty,AppLoading} from '@/shared/ui/workspace-data';
import {CalendarRange} from 'lucide-react';

const endpoint = '/api/staff/marks';
type TargetOptions = {targets: MarksTarget[]; today: string};

export function DirectorMarks({workspaceId}:{workspaceId:string}) {
  const [page,setPage] = useState(0);
  const [formId,setFormId] = useState('');
  const [closing,setClosing] = useState<MarksWindow>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const list = useAcademicResource<MarksOverview>(endpoint+'?'+new URLSearchParams({workspaceId,page:String(page)}));
  const options = useAcademicResource<TargetOptions>(formId ? endpoint+'?'+new URLSearchParams({workspaceId,view:'targets'}) : undefined);

  async function write(action: 'create' | 'close', id: string, revision: number, details?:MarksWindowInput) {
    if (pending) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId,id,action,revision,details}),
      });
      setMessage(action==='create'?'Marks window scheduled.':'Marks window closed.');
      if (action==='create') setPage(0);
      setFormId('');
      setClosing(undefined);
      list.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The marks window could not be saved.');
    } finally {
      setPending(false);
    }
  }

  return <section id="marks-windows" className="staff-card gradebook-panel" aria-labelledby="marks-windows-title">
    <div className="gradebook-director-heading">
      <h2 id="marks-windows-title">Submission windows</h2>
      {list.data && !formId && <button className="button primary" type="button" onClick={()=>{setError('');setMessage('');setFormId(crypto.randomUUID());options.reload()}}>
        Schedule marks window
      </button>}
    </div>
    {message && <p role="status">{message}</p>}
    {formId ? <div className="gradebook-editor">
      {options.loading && <AppLoading label="Loading teaching assignments…"/>}
      {options.error && <p role="alert" className="error">{options.error} <button className="text-button" type="button" onClick={options.reload}>Retry</button></p>}
      {options.data?.targets.length ? <WindowForm key={formId} options={options.data} pending={pending} error={error}
        onSave={draft=>void write('create',formId,0,draft)} onCancel={()=>setFormId('')}/>
        : <>{options.data && <p>No active subject teachers are assigned. Your School Admin can assign teachers in Classes & rosters.</p>}
          <button className="text-button gradebook-back" type="button" onClick={()=>setFormId('')}>Back to marks windows</button></>}
    </div> : <>
      {list.loading && <AppLoading label="Loading marks windows…"/>}
      {list.error && <p role="alert" className="error">{list.error} <button className="text-button" type="button" onClick={list.reload}>Retry</button></p>}
      {list.data && (list.data.windows.length ? <ul className="gradebook-list">{list.data.windows.map(window=><li key={window.id}>
        <div><h3>{window.title}</h3><p>{window.className} · {window.subject} · {window.teacherName}</p>
          <small>{marksDateRange(window.opensOn,window.closesOn)}</small>
        </div>
        <div className="gradebook-progress"><span>{window.status}</span><strong>{window.completed} of {window.total} recorded</strong></div>
        {(window.status==='Open' || window.status==='Scheduled') && <button className="button" type="button"
          aria-label={'Close marks window for '+window.title} onClick={()=>{setError('');setClosing(window)}}>Close entry</button>}
      </li>)}</ul> : <AppEmpty compact icon={CalendarRange} title="No marks windows scheduled">Schedule a window to let teachers enter marks for an assessment between two dates.</AppEmpty>)}
      {list.data && (page>0 || list.data.hasMore) && <div className="gradebook-actions gradebook-footer">
        <button className="button" type="button" onClick={()=>setPage(page-1)} disabled={!page}>Previous</button><span>Page {page+1}</span>
        <button className="button" type="button" onClick={()=>setPage(page+1)} disabled={!list.data.hasMore}>Next</button>
      </div>}
    </>}
    {closing && <Modal title="Close the marks window?" eyebrow="" onClose={()=>{if(!pending)setClosing(undefined)}} closeOnBackdrop={!pending}>
      <div className="modal-body">
        <p>The teacher’s saved entries for {closing.title} will stay available for viewing. Closing ends marks entry for this window.</p>
        {error && <p role="alert" className="error">{error} <button type="button" className="text-button"
          onClick={()=>{setClosing(undefined);setError('');list.reload()}}>Reload windows</button></p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={pending} onClick={()=>setClosing(undefined)}>Cancel</button>
          <button className="button primary" type="button" disabled={pending} onClick={()=>void write('close',closing.id,closing.revision)}>{pending?'Closing…':'Close marks window'}</button>
        </div>
      </div>
    </Modal>}
  </section>;
}

function WindowForm({options,pending,error,onSave,onCancel}:{
  options:TargetOptions;pending:boolean;error:string;onSave:(value:MarksWindowInput)=>void;onCancel:()=>void;
}) {
  const [target,setTarget] = useState('');
  const [title,setTitle] = useState('');
  const [opensOn,setOpensOn] = useState(options.today);
  const [closesOn,setClosesOn] = useState(options.today);
  const [max,setMax] = useState('');
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const assignment = target==='' ? undefined : options.targets[Number(target)];
    if (assignment) onSave({classId:assignment.classId,subject:assignment.subject,teacherId:assignment.teacherId,title,
      opensOn,closesOn,maxScore:Number(max)});
  }
  return <form className="gradebook-editor" onSubmit={submit}>
    <h3>Schedule a marks window</h3>
    <fieldset disabled={pending} className="gradebook-window-fields">
      <Field label="Assessment title"><input value={title} onChange={event=>setTitle(event.target.value)} minLength={3} maxLength={120} required/></Field>
      <Field label="Class, subject and teacher"><select value={target} onChange={event=>setTarget(event.target.value)} required>
        <option value="">Choose a teaching assignment</option>
        {options.targets.map((item,index)=><option key={JSON.stringify([item.classId,item.subject,item.teacherId])} value={index}>
          {item.className} · {item.subject} · {item.teacherName}
        </option>)}
      </select></Field>
      <Field label="Opens on"><input type="date" min={options.today} required value={opensOn} onChange={event=>{
        setOpensOn(event.target.value);if(event.target.value>closesOn)setClosesOn(event.target.value);
      }}/></Field>
      <Field label="Closes on"><input type="date" min={opensOn} required value={closesOn} onChange={event=>setClosesOn(event.target.value)}/></Field>
      <Field label="Maximum score"><input type="number" min={1} max={1000} required value={max} onChange={event=>setMax(event.target.value)}/></Field>
    </fieldset>
    <p>Both dates are included and use the school’s time zone.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="gradebook-actions">
      <button className="button" type="button" disabled={pending} onClick={onCancel}>Cancel</button>
      <button className="button primary" type="submit" disabled={pending}>{pending?'Scheduling…':'Schedule window'}</button>
    </div>
  </form>;
}
