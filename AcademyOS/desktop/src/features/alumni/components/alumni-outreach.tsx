'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import type {AlumniEvent,AlumniPerson,AlumniSnapshot,AlumniView} from '@/features/alumni/lib/alumni-outreach';
import {AlumniMentoring} from './alumni-mentoring';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './alumni-outreach.css';

const endpoint='/api/staff/alumni';
const calendar=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const inputDate=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
const statuses={scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled'} as const;

function indiaInput(date:string) {
  if(!date) return '';
  const parts=Object.fromEntries(inputDate.formatToParts(new Date(date)).map(({type,value})=>[type,value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}

type Campus=AlumniSnapshot['campuses'][number];
type Editor={id:string;campus:Campus}&({view:'directory';person?:AlumniPerson}|{view:'events';event?:AlumniEvent});

export function AlumniOutreach({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState('');
  const [view,setView]=useState<AlumniView>('directory');
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [notice,setNotice]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const [lastCampuses,setLastCampuses]=useState<Campus[]>([]);
  const returnFocus=useRef<HTMLButtonElement|null>(null);

  const params=new URLSearchParams({workspaceId,view,page:String(page)});
  if(campus) params.set('campus',campus);
  if(query) params.set('query',query);
  const {data,error,loading,reload}=useAcademicResource<AlumniSnapshot>(endpoint+'?'+params,true);
  const campuses=data?.campuses??(loading?lastCampuses:[]);
  const activeCampusId=data?.campusId??(campus||campuses[0]?.id);
  const selected=campuses.find(item=>item.id===activeCampusId);
  const canEdit=Boolean(selected&&data&&!loading&&!error);

  useEffect(()=>{if(data) setLastCampuses(data.campuses)},[data]);

  function selectCampus(value:string) {
    setCampus(value);
    setPage(0);
    setNotice('');
  }

  function selectView(value:AlumniView) {
    setView(value);
    setSearch('');
    setQuery('');
    setPage(0);
    setNotice('');
  }

  function open(button:HTMLButtonElement,kind:AlumniView,record?:AlumniEvent|AlumniPerson) {
    if(!selected||!canEdit) return;
    returnFocus.current=button;
    const base={id:record?.id??crypto.randomUUID(),campus:selected};
    if(kind==='events') setEditor({...base,view:kind,event:record as AlumniEvent|undefined});
    else setEditor({...base,view:kind,person:record as AlumniPerson|undefined});
    setNotice('');
  }

  const hasResults=Boolean(view==='directory'?data?.people.length:data?.events.length);
  return <div className="app-data-stack alumni-outreach">
    <WorkspaceSummary context="Alumni & Outreach overview" title="Alumni & Outreach"
      description="Manage alumni contacts, events and mentoring for your campus."
      action={campuses.length>0&&<Field label="Campus">
        <select value={activeCampusId??''} onChange={event=>selectCampus(event.target.value)}>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      stats={[
        {label:'Alumni in directory',value:data?.counts.alumni??'—',note:'Former students you can contact'},
        {label:'Upcoming events',value:data?.counts.upcoming??'—',note:'Reunions, talks and meet-ups ahead'},
      ]}/>
    {loading&&!data&&<AppLoading label="Loading Alumni &amp; Outreach…"/>}
    {error&&<div role="alert" className="arts-assets-message">
      <p>{error}</p>
      <button type="button" className="text-button" onClick={reload}>Retry</button>
      {campus&&<button type="button" className="text-button" onClick={()=>selectCampus('')}>Use my assigned campus</button>}
    </div>}
    {data&&!selected&&<p className="arts-assets-message">Ask School Admin to assign you to a campus.</p>}
    <section id="alumni-upcoming" className="arts-assets" aria-labelledby="alumni-upcoming-heading" aria-busy={loading}>
      <header className="arts-assets-heading">
        <div><h2 id="alumni-upcoming-heading">Upcoming events</h2><p>Times shown in IST</p></div>
        {selected&&<button type="button" className="button primary" disabled={!canEdit}
          onClick={event=>open(event.currentTarget,'events')}>Schedule event</button>}
      </header>
      {data&&selected&&!data.upcoming.length&&<p className="arts-assets-message">No upcoming events at this campus.</p>}
      {data&&data.upcoming.length>0&&<ul className="arts-assets-list alumni-list">
        {data.upcoming.map(item=><EventRow key={item.id} item={item} editable={canEdit}
          onEdit={button=>open(button,'events',item)}/>)}
      </ul>}
      {data&&data.counts.upcoming>5&&<a className="text-button" href="#alumni-register" onClick={()=>selectView('events')}>View all events</a>}
    </section>
    <section id="alumni-register" className="arts-assets" aria-labelledby="alumni-register-heading" aria-busy={loading}>
      <header className="arts-assets-heading">
        <div><h2 id="alumni-register-heading">{view==='directory'?'Alumni directory':'Event register'}</h2>{selected&&<p>{selected.name}</p>}</div>
        {selected&&view==='directory'&&<button type="button" className="button primary" disabled={!canEdit}
          onClick={event=>open(event.currentTarget,'directory')}>Add alumnus</button>}
      </header>
      {selected&&<>
        <div className="arts-assets-tabs" role="group" aria-label="Alumni registers">
          <button type="button" className="button" aria-pressed={view==='directory'} onClick={()=>selectView('directory')}>Directory</button>
          <button type="button" className="button" aria-pressed={view==='events'} onClick={()=>selectView('events')}>Events</button>
        </div>
        <form className="alumni-search" onSubmit={event=>{event.preventDefault();setQuery(search.trim());setPage(0)}}>
          <Field label={view==='directory'?'Search by name or graduation year':'Search by event title'}>
            <input type="search" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/>
          </Field>
          <button type="submit" className="button">Search</button>
          {query&&<button type="button" className="text-button" onClick={()=>{setSearch('');setQuery('');setPage(0)}}>Clear search</button>}
        </form>
      </>}
      {notice&&<p className="arts-assets-message" role="status">{notice}</p>}
      {data&&selected&&!hasResults&&<p className="arts-assets-message">
        {query?'No records match this search.':view==='directory'?'Add the first alumnus to this campus directory.':'No events have been scheduled at this campus.'}
      </p>}
      {hasResults&&<ul className="arts-assets-list alumni-list">
        {data?.people.map(person=><li key={person.id}>
          <div className="alumni-row">
            <div>
              <h3>{person.name}</h3>
              <p>Class of {person.batch}{person.city?' · '+person.city:''}</p>
              {(person.occupation||person.organisation)&&<p>{[person.occupation,person.organisation].filter(Boolean).join(' · ')}</p>}
              {(person.email||person.phone)&&<p>{[person.email,person.phone].filter(Boolean).join(' · ')}</p>}
            </div>
            <button type="button" className="button" disabled={!canEdit} aria-label={'Edit '+person.name}
              onClick={event=>open(event.currentTarget,'directory',person)}>Edit</button>
          </div>
        </li>)}
        {data?.events.map(item=><EventRow key={item.id} item={item} editable={canEdit}
          onEdit={button=>open(button,'events',item)}/>)}
      </ul>}
      {data&&(page>0||data.hasMore)&&<nav className="arts-assets-pagination" aria-label="Register pages">
        <button type="button" className="button" disabled={loading||page===0} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={loading||!data.hasMore} onClick={()=>setPage(page+1)}>Next</button>
      </nav>}
    </section>
    {selected&&<AlumniMentoring key={workspaceId+':'+selected.id} workspaceId={workspaceId} campus={selected}/>}
    {editor&&<RecordEditor workspaceId={workspaceId} editor={editor} returnFocus={returnFocus}
      onClose={()=>{setEditor(undefined);reload()}}
      onSaved={message=>{setEditor(undefined);setNotice(message);setSearch('');setQuery('');setPage(0);reload()}}/>}
  </div>;
}

function EventRow({item,editable,onEdit}:{item:AlumniEvent;editable:boolean;onEdit:(button:HTMLButtonElement)=>void}) {
  return <li>
    <div className="alumni-row">
      <div>
        <h3>{item.title}</h3>
        <p><time dateTime={item.startsAt}>{calendar.formatRange(new Date(item.startsAt),new Date(item.endsAt))}</time></p>
        <p>{item.venue}</p>
        {item.description&&<p>{item.description}</p>}
        <Badge tone={item.status==='cancelled'?'rose':item.status==='completed'?'sage':'blue'}>{statuses[item.status]}</Badge>
      </div>
      <button type="button" className="button" disabled={!editable} aria-label={'Edit '+item.title}
        onClick={event=>onEdit(event.currentTarget)}>Edit</button>
    </div>
  </li>;
}

function RecordEditor({workspaceId,editor,returnFocus,onClose,onSaved}:{
  workspaceId:string;editor:Editor;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;onSaved:(message:string)=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [archive,setArchive]=useState(false);
  const [error,setError]=useState('');
  const person=editor.view==='directory'?editor.person:undefined;
  const item=editor.view==='events'?editor.event:undefined;
  const title=archive?'Archive alumnus':editor.view==='events'?(item?'Edit event':'Schedule event'):(person?'Edit alumnus':'Add alumnus');

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy) return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const data=editor.view==='directory'
      ? {...values,batch:Number(values.batch)}
      : {...values,startsAt:values.startsAt+':00+05:30',endsAt:values.endsAt+':00+05:30',status:values.status??'scheduled'};
    if(!archive&&'startsAt' in data&&'endsAt' in data&&Date.parse(String(data.endsAt))<=Date.parse(String(data.startsAt))){
      setError('Choose an end time after the start time.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campusId:editor.campus.id,id:editor.id,view:editor.view,revision:person?.revision??item?.revision??0,data,archive,
      })});
      onSaved(archive?'Alumnus archived.':editor.view==='directory'?(person?'Alumni record updated.':'Alumnus added.'):(item?'Event updated.':'Event scheduled.'));
    }catch(caught){
      setError(caught instanceof Error?caught.message:'The record could not be saved.');
      setBusy(false);
    }
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor alumni-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{editor.campus.name}</p>
        {archive?<p>Archive <strong>{person?.name}</strong> from this campus directory?</p>:editor.view==='directory'?<>
          <Field label="Full name"><input name="name" maxLength={100} required defaultValue={person?.name}/></Field>
          <Field label="Graduation year"><input name="batch" type="number" min={1900} max={2100} required defaultValue={person?.batch}/></Field>
          <div className="alumni-fields">
            <Field label="Email (optional)"><input name="email" type="email" maxLength={254} defaultValue={person?.email}/></Field>
            <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={32} defaultValue={person?.phone}/></Field>
            <Field label="Occupation or course (optional)"><input name="occupation" maxLength={120} defaultValue={person?.occupation}/></Field>
            <Field label="Employer or institution (optional)"><input name="organisation" maxLength={160} defaultValue={person?.organisation}/></Field>
          </div>
          <Field label="City (optional)"><input name="city" maxLength={100} defaultValue={person?.city}/></Field>
        </>:<>
          <Field label="Event title"><input name="title" maxLength={160} required defaultValue={item?.title}/></Field>
          <div className="alumni-fields">
            <Field label="Starts (IST)"><input name="startsAt" type="datetime-local" required defaultValue={indiaInput(item?.startsAt??'')}/></Field>
            <Field label="Ends (IST)"><input name="endsAt" type="datetime-local" required defaultValue={indiaInput(item?.endsAt??'')}/></Field>
          </div>
          <Field label="Venue"><input name="venue" maxLength={200} required defaultValue={item?.venue}/></Field>
          <Field label="Details (optional)"><textarea name="description" rows={3} maxLength={1000} defaultValue={item?.description}/></Field>
          {item&&<Field label="Event status"><select name="status" defaultValue={item.status}>
            {Object.entries(statuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>}
        </>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          {person&&!archive&&<button type="button" className="text-button danger-text"
            onClick={()=>{setArchive(true);setError('')}}>Archive alumnus</button>}
          <button type="button" className="button" onClick={onClose}>{archive?'Keep alumnus':'Cancel'}</button>
          <button type="submit" className={archive?'button danger':'button primary'}>
            {busy?'Saving…':archive?'Archive alumnus':person||item?'Save changes':title}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
