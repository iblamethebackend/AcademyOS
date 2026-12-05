'use client';

import {useState,type FormEvent} from 'react';
import {markKinds,validMarkScore,type MarkEntry,type MarksSheet,type TeacherMarks} from '@/features/academics/lib/gradebook';
import {marksDateRange} from '@/features/teacher/lib/model';
import {Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {TeacherBadge,TeacherEmpty,TeacherPanel} from './teacher-ui';
import '@/features/academics/styles/gradebook.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/teacher/marks';

export function ConnectedGradebook({workspaceId}:{workspaceId:string}) {
  const [id,setId] = useState('');
  const [page,setPage] = useState(0);
  const [message,setMessage] = useState('');
  const list = useAcademicResource<TeacherMarks>(id ? undefined : endpoint+'?'+new URLSearchParams({workspaceId,page:String(page)}));
  const detail = useAcademicResource<MarksSheet>(id ? endpoint+'?'+new URLSearchParams({workspaceId,id}) : undefined);
  const resource = id ? detail : list;
  return <TeacherPanel className="gradebook-panel" title={id ? detail.data?.window.title ?? 'Marks sheet' : 'Marks windows'}>
    <div className="gradebook-body">
      {id && <button className="text-button gradebook-back" type="button" onClick={()=>{setId('');setMessage('');list.reload()}}>Back to marks windows</button>}
      {message && <p role="status">{message}</p>}
      {resource.loading && <AppLoading label="Loading marks…"/>}
      {resource.error && <p role="alert" className="tr-error">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
      {!id && list.data && <>
        {list.data.windows.length ? <ul className="gradebook-list">{list.data.windows.map(window=><li key={window.id}>
          <div><h3>{window.title}</h3><p>{window.className} · {window.subject}</p>
            <small>{marksDateRange(window.opensOn,window.closesOn)} · {window.maxScore} marks</small>
          </div>
          <TeacherBadge tone={window.status==='Open' || window.status==='Submitted' ? 'sage' : 'neutral'}>{window.status}</TeacherBadge>
          <button className="button" type="button" aria-label={'Open marks sheet for '+window.title} onClick={()=>{setId(window.id);detail.reload()}}>Open sheet</button>
        </li>)}</ul> : <TeacherEmpty icon="chart" title="No marks windows" description="When your school assigns you a marks window, it will appear here."/>}
        {(page>0 || list.data.hasMore) && <div className="gradebook-actions" aria-label="Marks window pages">
          <button className="button" type="button" onClick={()=>setPage(page-1)} disabled={!page}>Previous</button>
          <span>Page {page+1}</span>
          <button className="button" type="button" onClick={()=>setPage(page+1)} disabled={!list.data.hasMore}>Next</button>
        </div>}
      </>}
      {id && detail.data && <MarksEditor key={id+':'+detail.data.window.revision} sheet={detail.data} workspaceId={workspaceId}
        onSaved={submitted=>{setMessage(submitted?'Marks submitted.':'Marks draft saved.');detail.reload()}}
        onEdit={()=>setMessage('')}
        onReload={()=>{setMessage('');detail.reload()}}/>}
    </div>
  </TeacherPanel>;
}

function MarksEditor({sheet,workspaceId,onSaved,onEdit,onReload}:{
  sheet: MarksSheet; workspaceId: string; onSaved: (submitted:boolean)=>void; onEdit:()=>void; onReload: ()=>void;
}) {
  const [draft,setDraft] = useState(()=>new Map(sheet.students.map(({id,entry})=>[id,{...entry,value:entry.score?.toString() ?? ''}])));
  const [query,setQuery] = useState('');
  const [review,setReview] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const {window,students} = sheet;
  const editable = window.status === 'Open';
  const invalid = new Set<string>();
  const entries: MarkEntry[] = [];
  for (const [studentId,entry] of draft) {
    if (entry.kind==='Missing') continue;
    const score = entry.kind==='Score' ? Number(entry.value) : null;
    if (entry.kind==='Score' && (!entry.value.trim() || !validMarkScore(score,window.maxScore))) {
      invalid.add(studentId);
    } else {
      entries.push({studentId,kind:entry.kind,score,remark:entry.remark});
    }
  }
  const complete = entries.length === students.length && students.length>0;
  const changed = students.some(({id,entry})=>{
    const value = draft.get(id)!;
    return value.kind!==entry.kind || (value.kind!=='Missing' &&
      (value.remark!==entry.remark || (value.kind==='Score' && Number(value.value)!==entry.score)));
  });
  const needle = query.trim().toLowerCase();
  const visible = students.filter(student=>(student.name+' '+student.admissionNo).toLowerCase().includes(needle));

  function change(studentId: string, patch: Partial<MarkEntry & {value:string}>) {
    const entry = draft.get(studentId);
    if (!entry) return;
    const next = new Map(draft);
    next.set(studentId,{...entry,...patch});
    setDraft(next);
    setError('');
    onEdit();
  }

  async function save(submitting: boolean) {
    if (!editable || pending || invalid.size || (submitting && !complete)) return;
    setPending(true);
    setError('');
    try {
      await academicRequest(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,id:window.id,revision:window.revision,entries,action:submitting?'submit':'save'}),
      });
      onSaved(submitting);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Marks could not be saved.');
    } finally {
      setPending(false);
    }
  }

  const total = students.length;
  return <div className="gradebook-editor">
    <div className="gradebook-actions">
      <span>{window.className} · {window.subject} · {window.maxScore} marks</span>
      <TeacherBadge tone={editable || window.status==='Submitted' ? 'sage' : 'neutral'}>{window.status}</TeacherBadge>
    </div>
    <p>{window.status==='Submitted'?'Submitted marks are locked.':window.status==='Closed'?'This entry window is closed.'
      : 'Entry window '+marksDateRange(window.opensOn,window.closesOn) + ' (school time).'}</p>
    {total ? <>
      <div className="gradebook-tools">
        <p role="status"><strong>{entries.length} of {total}</strong> recorded{invalid.size ? ' · '+invalid.size+' invalid' : ''}</p>
        {total>4 && <label className="tr-field">Find a student<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>}
      </div>
      {visible.length ? <ul className="gradebook-list">{visible.map(({id,name,admissionNo})=>{
        const entry = draft.get(id)!;
        return <li className={'gradebook-student'+(editable?' is-editable':'')} key={id}>
          <div><h3>{name}</h3><small>{admissionNo}</small></div>
          {editable ? <>
            <label className="tr-field">Entry type<select aria-label={'Entry type for '+name} value={entry.kind} disabled={pending}
              onChange={event=>change(id,{kind:event.target.value as MarkEntry['kind']})}>
              {markKinds.map(kind=><option key={kind}>{kind}</option>)}
            </select></label>
            {entry.kind==='Score' && <label className="tr-field">Score / {window.maxScore}<input aria-label={'Score for '+name} type="number" inputMode="decimal"
              min={0} max={window.maxScore} step="0.01" value={entry.value} disabled={pending} aria-invalid={invalid.has(id)}
              onChange={event=>change(id,{value:event.target.value})}/></label>}
            {entry.kind!=='Missing' && <label className="tr-field gradebook-remark">Private remark<input aria-label={'Private remark for '+name}
              value={entry.remark} disabled={pending} maxLength={300} onChange={event=>change(id,{remark:event.target.value})}/></label>}
          </> : <div className="gradebook-result"><strong>{entry.kind==='Score' ? entry.score+' / '+window.maxScore : entry.kind}</strong>{entry.remark && <p>{entry.remark}</p>}</div>}
        </li>;
      })}</ul> : <p>No students match this search.</p>}
    </> : <TeacherEmpty icon="people" title="No students in this sheet" description={window.status==='Submitted'
      ? 'No submitted entries match the current roster.' : 'Student records will appear when your school adds them to this class.'}/>}
    {error && !review && <p role="alert" className="tr-error">{error} <button className="text-button" type="button" onClick={onReload}>Reload sheet</button></p>}
    {editable && total>0 && <div className="gradebook-actions gradebook-footer">
      <p>{invalid.size ? 'Use a score from 0 to '+window.maxScore+' with up to two decimal places.'
        : !complete ? 'Record every student before submitting.' : 'Ready to submit for your school.'}</p>
      <button className="button" type="button" disabled={pending || !!invalid.size || !changed} onClick={()=>void save(false)}>{pending?'Saving…':'Save draft'}</button>
      <button className="button primary" type="button" disabled={pending || !complete}
        onClick={()=>{setError('');setReview(true)}}>Review and submit</button>
    </div>}
    {review && <Modal title="Submit marks?" eyebrow="" className="teacher-dialog" closeOnBackdrop={!pending}
      onClose={()=>{if(!pending)setReview(false)}}>
      <form className="modal-body" onSubmit={(event: FormEvent<HTMLFormElement>)=>{event.preventDefault();void save(true)}}>
        <p>Submit {entries.length} entries for {window.className} · {window.subject}. Submitting locks this sheet for school review.</p>
        {error && <p role="alert" className="tr-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={pending} onClick={()=>setReview(false)}>Keep reviewing</button>
          <button className="button primary" type="submit" disabled={pending}>{pending?'Submitting…':'Submit marks'}</button>
        </div>
      </form>
    </Modal>}
  </div>;
}
