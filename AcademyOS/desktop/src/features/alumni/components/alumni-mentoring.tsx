'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useRef,useState,type FormEvent,type RefObject} from 'react';
import {
  isMentoringStatus,mentoringStatuses,type AlumniMentor,type MentorSearch,type MentoringRegister,type MentoringRequest,type MentoringStatus,
} from '@/features/alumni/lib/alumni-mentoring';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/alumni/mentoring';
const tones:Record<MentoringStatus,string>={
  requested:'sand',matched:'blue',in_progress:'lilac',completed:'sage',cancelled:'neutral',
};

type Campus={id:string;name:string};
type Editor={id:string;record?:MentoringRequest};

export function AlumniMentoring({workspaceId,campus}:{workspaceId:string;campus:Campus}) {
  const [status,setStatus]=useState<MentoringStatus|'all'>('all');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const returnFocus=useRef<HTMLButtonElement|null>(null);
  const params=new URLSearchParams({workspaceId,campus:campus.id,status,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<MentoringRegister>(endpoint+'?'+params,true);

  function open(button:HTMLButtonElement,record?:MentoringRequest) {
    returnFocus.current=button;
    setNotice('');
    setEditor({id:record?.id??crypto.randomUUID(),record});
  }

  return <section id="alumni-mentoring" className="arts-assets" aria-labelledby="alumni-mentoring-heading" aria-busy={loading}>
    <header className="arts-assets-heading">
      <div>
        <h2 id="alumni-mentoring-heading">Mentoring requests</h2>
        <p>{campus.name}{data&&' · '+data.counts.waiting+' waiting for a mentor · '+data.counts.active+' active'}</p>
      </div>
      <button type="button" className="button primary" disabled={!data||!!error||loading}
        onClick={event=>open(event.currentTarget)}>Record request</button>
    </header>
    <div className="alumni-mentoring-filter">
      <Field label="Filter by status">
        <select value={status} onChange={event=>{
          const value=event.target.value;
          if(value==='all'||isMentoringStatus(value)){setStatus(value);setPage(0);setNotice('')}
        }}>
          <option value="all">All statuses</option>
          {Object.entries(mentoringStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
    </div>
    {notice&&<p role="status" className="arts-assets-message">{notice}</p>}
    {loading&&!data&&<AppLoading label="Loading mentoring requests…"/>}
    {error&&<div className="arts-assets-message" role="alert">
      <p>{error}</p><button type="button" className="text-button" onClick={reload}>Retry</button>
    </div>}
    {data&&!data.requests.length&&<p className="arts-assets-message">
      {status==='all'?'No mentoring requests at this campus.':'No requests with this status.'}
    </p>}
    {!!data?.requests.length&&<ul className="arts-assets-list alumni-list">
      {data.requests.map(record=><li key={record.id}>
        <div className="alumni-row">
          <div>
            <h3>{record.topic}</h3>
            <p>Requested for {record.requester}</p>
            <p>{record.mentor?'Mentor: '+record.mentor.name+(record.mentor.archived?' (archived)':''):'No mentor assigned'}</p>
            {record.details&&<p>{record.details}</p>}
            <Badge tone={tones[record.status]}>{mentoringStatuses[record.status]}</Badge>
          </div>
          <button type="button" className="button" disabled={loading||!!error}
            aria-label={'Edit '+record.topic} onClick={event=>open(event.currentTarget,record)}>Edit</button>
        </div>
      </li>)}
    </ul>}
    {data&&(page>0||data.hasMore)&&<nav className="arts-assets-pagination" aria-label="Mentoring request pages">
      <button type="button" className="button" disabled={loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={loading||!data.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
    </nav>}
    {editor&&<MentoringEditor workspaceId={workspaceId} campus={campus} editor={editor} returnFocus={returnFocus}
      onClose={()=>{setEditor(undefined);reload()}}
      onSaved={()=>{
        setNotice(editor.record?'Mentoring request updated.':'Mentoring request recorded.');
        setEditor(undefined);setPage(0);setStatus('all');reload();
      }}/>}
  </section>;
}

function MentoringEditor({workspaceId,campus,editor,returnFocus,onClose,onSaved}:{
  workspaceId:string;campus:Campus;editor:Editor;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;onSaved:()=>void;
}) {
  const record=editor.record;
  const [mentor,setMentor]=useState(record?.mentor??null);
  const [status,setStatus]=useState<MentoringStatus>(record?.status??'requested');
  const [finding,setFinding]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  function choose(person:AlumniMentor) {
    setMentor(person);
    if(status==='requested') setStatus('matched');
    setFinding(false);
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||finding) return;
    const values=new FormData(event.currentTarget);
    const requester=String(values.get('requester')??'').trim();
    const topic=String(values.get('topic')??'').trim();
    if(!requester||!topic){setError('Enter who the request is for and what they need help with.');return}
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({
          workspaceId,campusId:campus.id,id:editor.id,revision:record?.revision??0,requester,topic,
          details:String(values.get('details')??''),status,mentorId:mentor?.id??null,
        })});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save the request. Try again.');
      setBusy(false);
    }
  }

  const title=record?'Edit mentoring request':'Record mentoring request';
  return <Modal title={title} eyebrow="" className="arts-asset-editor alumni-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{campus.name}</p>
        <Field label="Requested for"><input name="requester" required maxLength={120} defaultValue={record?.requester}
          placeholder="Name or group"/></Field>
        <Field label="Mentoring topic"><input name="topic" required maxLength={160} defaultValue={record?.topic}/></Field>
        <Field label="Details (optional)"><textarea name="details" rows={3} maxLength={1000} defaultValue={record?.details}/></Field>
        <fieldset className="alumni-mentor-picker">
          <legend>Mentor</legend>
          {mentor&&<p role="status">{mentor.name} · Class of {mentor.batch}{mentor.archived?' (archived)':''}</p>}
          <button type="button" className="button" aria-expanded={finding} aria-controls="alumni-mentor-search"
            onClick={()=>setFinding(value=>!value)}>{finding?'Close mentor search':mentor?'Change mentor':'Find a mentor'}</button>
          {mentor&&<button type="button" className="text-button" onClick={()=>{
            setMentor(null);if(status!=='cancelled')setStatus('requested');
          }}>Remove mentor</button>}
          {finding&&<MentorPicker workspaceId={workspaceId} campus={campus.id} choose={choose}/>}
        </fieldset>
        <Field label="Status">
          <select value={status} onChange={event=>{if(isMentoringStatus(event.target.value))setStatus(event.target.value)}}>
            {Object.entries(mentoringStatuses).map(([value,label])=><option key={value} value={value}
              disabled={value==='requested'?!!mentor:value!=='cancelled'&&(!mentor||(mentor.archived&&value!=='completed'))}>
              {label}
            </option>)}
          </select>
        </Field>
        {mentor?.archived&&status!=='completed'&&status!=='cancelled'&&
          <p className="arts-assets-message">Choose an active mentor, complete the request, or cancel it.</p>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={finding||!!mentor?.archived&&status!=='completed'&&status!=='cancelled'}>
            {busy?'Saving…':record?'Save changes':'Record request'}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}

function MentorPicker({workspaceId,campus,choose}:{workspaceId:string;campus:string;choose:(person:AlumniMentor)=>void}) {
  const [input,setInput]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const params=new URLSearchParams({workspaceId,campus,view:'mentors',query,page:String(page)});
  const {data,error,loading,reload}=useAcademicResource<MentorSearch>(endpoint+'?'+params);
  function search(){setQuery(input.trim());setPage(0)}
  return <div id="alumni-mentor-search" aria-busy={loading}>
    <div className="alumni-search">
      <Field label="Search by name, batch or occupation">
        <input type="search" value={input} maxLength={100} onChange={event=>setInput(event.target.value)}
          onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();search()}}}/>
      </Field>
      <button type="button" className="button" onClick={search}>Search</button>
    </div>
    {loading&&<AppLoading label="Looking up alumni…"/>}
    {error&&<div role="alert"><p>{error}</p><button type="button" className="text-button" onClick={reload}>Retry</button></div>}
    {data&&!data.mentors.length&&<p>{query?'No active alumni match this search.':'No active alumni are registered at this campus.'}</p>}
    {!!data?.mentors.length&&<ul className="arts-assets-list alumni-list">
      {data.mentors.map(person=><li key={person.id} className="alumni-row">
        <div><strong>{person.name}</strong><p>Class of {person.batch}{person.occupation?' · '+person.occupation:''}</p></div>
        <button type="button" className="button" aria-label={'Select '+person.name} onClick={()=>choose(person)}>Select</button>
      </li>)}
    </ul>}
    {data&&(page>0||data.hasMore)&&<nav className="arts-assets-pagination" aria-label="Mentor search pages">
      <button className="button" type="button" disabled={page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={!data.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
    </nav>}
  </div>;
}
