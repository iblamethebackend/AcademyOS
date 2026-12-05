'use client';

import {timeZoneName} from '@/shared/lib/time-zone-name';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {medicalCampKinds,medicalCampViews,type MedicalCamp,type MedicalCampPage,type MedicalCampView} from '@/features/medical/lib/medical-camps';
import type {MedicalCampus} from '@/features/medical/lib/medical-room';
import {dateLabel} from '@/shared/lib/dates';
import {Badge,Field} from '@/shared/ui/primitives';
import {MedicalCampConsentRegister} from './medical-camp-consent-register';
import {MedicalConsentDownloadLog} from './medical-consent-download-log';
import {MedicalConsentExportHistory} from './medical-consent-export-history';
import {MedicalCampAttendance} from './medical-camp-attendance';
import {useAcademicRequest,useAcademicResource,useSampleAcademicData,type AcademicRequest} from '@/shared/hooks/use-academic-resource';
import './medical-camps.css';

const endpoint='/api/staff/medical-room/camps';
const timeLabel=new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'UTC'});
const formatTime=(time:string)=>timeLabel.format(new Date('2000-01-01T'+time+':00Z'));

type CampAction=
  | {kind:'schedule';id:string}
  | {kind:'reschedule'|'cancel';record:MedicalCamp};

function saveCamp(request:AcademicRequest,values:Record<string,unknown>) {
  return request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
}

export function MedicalCamps({workspaceId,campuses,loading,error,onRetry}:{
  workspaceId:string;campuses:MedicalCampus[];loading:boolean;error?:string;onRetry:()=>void;
}) {
  const sample=useSampleAcademicData();
  const [campus,setCampus]=useState('');
  const [view,setView]=useState<MedicalCampView>('upcoming');
  const [page,setPage]=useState(0);
  const [action,setAction]=useState<CampAction>();
  const [register,setRegister]=useState('');
  const [notice,setNotice]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  const scheduleButton=useRef<HTMLButtonElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);

  const resource=useAcademicResource<MedicalCampPage>(campuses.length?endpoint+'?'+new URLSearchParams({
    workspaceId,view,page:String(page),...(campus?{campus}:{}),
  }):undefined,true);
  const data=resource.error?undefined:resource.data;
  const campusError=resource.error||(!campuses.length?error:undefined);
  const controlsDisabled=!!action||resource.loading;

  function closeAction() {
    setAction(undefined);
    requestAnimationFrame(()=>(trigger.current?.isConnected?trigger.current:scheduleButton.current)?.focus());
  }

  function saved(kind:CampAction['kind']) {
    setNotice(kind==='schedule'?'Camp scheduled.':kind==='reschedule'?'Camp updated.':'Camp cancelled.');
    if(kind==='schedule')setView('upcoming');
    if(kind!=='cancel')setPage(0);
    else if(page>0&&data?.records.length===1)setPage(page-1);
    setAction(undefined);
    resource.reload();
    requestAnimationFrame(()=>heading.current?.focus());
  }

  return <section id="medical-camps" className="arts-assets medical-room medical-camps" aria-labelledby="medical-camps-heading">
    <header className="arts-assets-heading">
      <div><h2 id="medical-camps-heading" ref={heading} tabIndex={-1}>Vaccination &amp; health camps</h2>
        <p>See what’s scheduled at your assigned campuses.</p></div>
      <button ref={scheduleButton} type="button" className="button primary" disabled={!data||controlsDisabled} onClick={()=>{
        trigger.current=null;setAction({kind:'schedule',id:crypto.randomUUID()});setRegister('');setNotice('');
      }}>Schedule camp</button>
    </header>
    {action?.kind==='schedule'&&data&&<CampEditor key={action.id} workspaceId={workspaceId} id={action.id}
      campuses={campuses} campus={campus} today={data.today} onClose={closeAction} onSaved={()=>saved('schedule')}/>}
    {!!campuses.length&&<>
      <nav className="arts-assets-tabs" aria-label="Camp schedule views">
        {(Object.keys(medicalCampViews) as MedicalCampView[]).map(option=><button key={option} type="button"
          className="button" disabled={!!action} aria-pressed={view===option} onClick={()=>{
            setView(option);setPage(0);setRegister('');setNotice('');
          }}>{medicalCampViews[option]}</button>)}
      </nav>
      <div className="arts-assets-filters medical-filters medical-camp-toolbar">
        {campuses.length>1&&<Field label="Camp campus"><select value={campus} disabled={!!action} onChange={event=>{
          setCampus(event.target.value);setPage(0);setRegister('');setNotice('');
        }}>
          <option value="">All assigned campuses</option>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        <button type="button" className="button" disabled={controlsDisabled} onClick={resource.reload}>Refresh schedule</button>
        {data&&<p className="medical-visit-meta">Times in {timeZoneName(data.timezone)}</p>}
      </div>
    </>}
    {notice&&<p className="arts-assets-message" role="status">{notice}</p>}
    {campusError&&<p className="error" role="alert">{campusError}{' '}
      <button type="button" className="text-button" onClick={resource.error?resource.reload:onRetry}>Retry</button>
    </p>}
    {(loading||resource.loading)&&!data&&<p className="arts-assets-message" role="status">Loading camp schedule…</p>}
    {!campuses.length&&!loading&&!campusError&&<p className="arts-assets-message">Ask your School Admin to assign you to a campus.</p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {view==='upcoming'?'No upcoming camps at the selected campuses.':'No past or cancelled camps at the selected campuses.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label={view==='upcoming'?'Upcoming camps':'Past and cancelled camps'}>
      {data.records.map(camp=><li key={camp.id} className="arts-asset-row medical-camp-row">
        <div className="medical-camp-date">
          <time dateTime={camp.date}>{dateLabel(camp.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}</time>
          <span>{formatTime(camp.startsAt)} – {formatTime(camp.endsAt)}</span>
        </div>
        <div className="arts-asset-main">
          <h3>{camp.title}</h3>
          <p>{medicalCampKinds[camp.kind]} · {campuses.find(item=>item.id===camp.campusId)?.name} · {camp.venue}</p>
        </div>
        <div className="arts-asset-controls">
          {!sample&&<><button type="button" className="button" disabled={controlsDisabled}
            aria-expanded={register===camp.id} aria-controls={register===camp.id?'camp-attendance-'+camp.id:undefined}
            aria-label={(register===camp.id?'Hide attendance for ':'View attendance for ')+camp.title}
            onClick={()=>setRegister(register===camp.id?'':camp.id)}>
            {register===camp.id?'Hide attendance':'Attendance'}
          </button>
          {camp.kind==='vaccination'&&camp.status==='scheduled'&&<button type="button" className="button" disabled={controlsDisabled}
            aria-expanded={register==='consent-'+camp.id} aria-controls={register==='consent-'+camp.id?'camp-consent-'+camp.id:undefined}
            aria-label={(register==='consent-'+camp.id?'Hide consent register for ':'View consent register for ')+camp.title}
            onClick={()=>setRegister(register==='consent-'+camp.id?'':'consent-'+camp.id)}>
            {register==='consent-'+camp.id?'Hide consent register':'Consent register'}
          </button>}
          {camp.kind==='vaccination'&&<button type="button" className="button" disabled={controlsDisabled}
            aria-expanded={register==='exports-'+camp.id}
            aria-controls={register==='exports-'+camp.id?'camp-export-history-'+camp.id:undefined}
            aria-label={(register==='exports-'+camp.id?'Hide export history for ':'View export history for ')+camp.title}
            onClick={()=>setRegister(register==='exports-'+camp.id?'':'exports-'+camp.id)}>
            {register==='exports-'+camp.id?'Hide export history':'Export history'}
          </button>}
          {camp.kind==='vaccination'&&<button type="button" className="button" disabled={controlsDisabled}
            aria-expanded={register==='downloads-'+camp.id}
            aria-controls={register==='downloads-'+camp.id?'camp-download-log-'+camp.id:undefined}
            aria-label={(register==='downloads-'+camp.id?'Hide CSV download log for ':'View CSV download log for ')+camp.title}
            onClick={()=>setRegister(register==='downloads-'+camp.id?'':'downloads-'+camp.id)}>
            {register==='downloads-'+camp.id?'Hide CSV download log':'CSV download log'}
          </button>}
          </>}{view==='history'?<Badge tone={camp.status==='cancelled'?'rose':'neutral'}>
            {camp.status==='cancelled'?'Cancelled':'Past'}
          </Badge>:<>
            <button type="button" className="button" disabled={controlsDisabled} aria-label={'Reschedule '+camp.title} onClick={event=>{
              trigger.current=event.currentTarget;setAction({kind:'reschedule',record:camp});setRegister('');setNotice('');
            }}>Reschedule</button>
            <button type="button" className="button" disabled={controlsDisabled} aria-label={'Cancel '+camp.title} onClick={event=>{
              trigger.current=event.currentTarget;setAction({kind:'cancel',record:camp});setRegister('');setNotice('');
            }}>Cancel camp</button>
          </>}
        </div>
        {register==='consent-'+camp.id&&camp.kind==='vaccination'&&camp.status==='scheduled'&&<div className="medical-camp-row-editor">
          <MedicalCampConsentRegister key={camp.id+':'+camp.revision} workspaceId={workspaceId} camp={camp}/>
        </div>}
        {camp.kind==='vaccination'&&register==='exports-'+camp.id&&<div className="medical-camp-row-editor">
          <MedicalConsentExportHistory key={camp.id} workspaceId={workspaceId} camp={camp} timezone={data.timezone}/>
        </div>}
        {camp.kind==='vaccination'&&register==='downloads-'+camp.id&&<div className="medical-camp-row-editor">
          <MedicalConsentDownloadLog key={camp.id} workspaceId={workspaceId} camp={camp} timezone={data.timezone}/>
        </div>}
        {register===camp.id&&<div className="medical-camp-row-editor">
          <MedicalCampAttendance workspaceId={workspaceId} camp={camp} id={'camp-attendance-'+camp.id}/>
        </div>}
        {action&&action.kind!=='schedule'&&action.record.id===camp.id&&<div className="medical-camp-row-editor">
          {action.kind==='reschedule'?<CampEditor workspaceId={workspaceId} id={camp.id} record={camp}
            campuses={campuses} campus={camp.campusId} today={data.today} onClose={closeAction} onSaved={()=>saved('reschedule')}/>
            :<CancelCamp workspaceId={workspaceId} record={camp} onClose={closeAction} onSaved={()=>saved('cancel')}/>}
        </div>}
      </li>)}
    </ul>}
    {(page>0||data?.hasMore)&&<nav className="arts-assets-pagination" aria-label="Camp schedule pages">
      <button type="button" className="button" disabled={!page||controlsDisabled} onClick={()=>{setPage(page-1);setRegister('')}}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore||controlsDisabled||page>=10000}
        onClick={()=>{setPage(page+1);setRegister('')}}>Next</button>
    </nav>}
  </section>;
}

function CampEditor({workspaceId,id,record,campuses,campus,today,onClose,onSaved}:{
  workspaceId:string;id:string;record?:MedicalCamp;campuses:MedicalCampus[];campus:string;today:string;
  onClose:()=>void;onSaved:()=>void;
}) {
  const request=useAcademicRequest();
  const nameField=useRef<HTMLInputElement>(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{nameField.current?.focus()},[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(saving)return;
    const form=new FormData(event.currentTarget);
    setSaving(true);setError('');
    try {
      await saveCamp(request,{workspaceId,id,campus:record?.campusId??form.get('campus'),action:record?'reschedule':'schedule',
        revision:record?.revision,kind:form.get('kind'),title:form.get('title'),venue:form.get('venue'),
        date:form.get('date'),startsAt:form.get('startsAt'),endsAt:form.get('endsAt')});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The camp could not be saved.');setSaving(false);
    }
  }

  return <form className="medical-editor arts-asset-editor" aria-labelledby="medical-camp-editor-heading" onSubmit={submit}>
    <h3 id="medical-camp-editor-heading">{record?'Reschedule camp':'Schedule a camp'}</h3>
    <fieldset disabled={saving}>
      <Field label="Camp name"><input name="title" ref={nameField} required maxLength={100} defaultValue={record?.title}/></Field>
      <div className="arts-asset-fields medical-camp-fields">
        <Field label="Camp type"><select name="kind" required defaultValue={record?.kind??''}>
          <option value="" disabled>Choose a type</option>
          {Object.entries(medicalCampKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>
        {record?<p className="arts-asset-context">Campus <strong>{campuses.find(item=>item.id===record.campusId)?.name}</strong></p>
          :<Field label="Campus"><select name="campus" required defaultValue={campus||(campuses.length===1?campuses[0].id:'')}>
            <option value="" disabled>Choose a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>}
        <Field label="Venue"><input name="venue" required maxLength={120} defaultValue={record?.venue}/></Field>
        <Field label="Camp date"><input name="date" type="date" min={today} required defaultValue={record?.date}/></Field>
        <Field label="Start time"><input name="startsAt" type="time" required defaultValue={record?.startsAt}/></Field>
        <Field label="End time"><input name="endsAt" type="time" required defaultValue={record?.endsAt}/></Field>
      </div>
    </fieldset>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={saving} onClick={onClose}>Cancel</button>
      <button type="submit" className="button primary" disabled={saving}>
        {saving?'Saving…':record?'Save changes':'Save camp'}
      </button>
    </div>
  </form>;
}

function CancelCamp({workspaceId,record,onClose,onSaved}:{
  workspaceId:string;record:MedicalCamp;onClose:()=>void;onSaved:()=>void;
}) {
  const request=useAcademicRequest();
  const keepButton=useRef<HTMLButtonElement>(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{keepButton.current?.focus()},[]);

  async function cancel() {
    if(saving)return;
    setSaving(true);setError('');
    try {
      await saveCamp(request,{workspaceId,id:record.id,campus:record.campusId,revision:record.revision,action:'cancel'});
      onSaved();
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The camp could not be cancelled.');setSaving(false);
    }
  }

  return <div className="medical-editor" role="group" aria-labelledby="medical-camp-cancel-heading">
    <h3 id="medical-camp-cancel-heading">Cancel {record.title}?</h3>
    <p className="medical-visit-meta">The camp will move to Past &amp; cancelled.</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" ref={keepButton} disabled={saving} onClick={onClose}>Keep camp</button>
      <button type="button" className="button primary" disabled={saving} onClick={()=>void cancel()}>
        {saving?'Cancelling…':'Confirm cancellation'}
      </button>
    </div>
  </div>;
}
