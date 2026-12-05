'use client';

import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {
  consentLabels,type ConsentStatus,medicalAttendanceStatuses,type MedicalAttendancePage,type MedicalAttendanceRecord,type MedicalAttendanceStatus,type MedicalCamp,
} from '@/features/medical/lib/medical-camps';
import type {MedicalStudent} from '@/features/medical/lib/medical-room';
import {MedicalStudentSearch} from './medical-student-search';
import {Badge,Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/medical-room/camps/attendance';
type Draft={student:MedicalStudent;record?:MedicalAttendanceRecord};

export function MedicalCampAttendance({workspaceId,camp,id}:{workspaceId:string;camp:MedicalCamp;id:string}) {
  const scope={workspaceId,camp:camp.id,campus:camp.campusId};
  const heading=useRef<HTMLHeadingElement>(null);
  const addButton=useRef<HTMLButtonElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const searchInput=useRef<HTMLInputElement>(null);
  const [adding,setAdding]=useState(false);
  const [draft,setDraft]=useState<Draft>();
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [notice,setNotice]=useState('');

  const resource=useAcademicResource<MedicalAttendancePage>(endpoint+'?'+new URLSearchParams({
    ...scope,q:query,page:String(page),
  }),true);
  const data=resource.error?undefined:resource.data;
  const busy=resource.loading||adding||!!draft;
  useEffect(()=>{heading.current?.focus()},[]);
  useEffect(()=>{if(adding)searchInput.current?.focus()},[adding]);

  function closeEditor() {
    setAdding(false);setDraft(undefined);
    requestAnimationFrame(()=>(trigger.current?.isConnected?trigger.current:addButton.current)?.focus());
  }

  function saved(status:MedicalAttendanceStatus) {
    setAdding(false);setDraft(undefined);
    setNotice(status==='voided'?'Attendance entry voided.':'Attendance entry saved.');
    if(!draft?.record){setQuery('');setPage(0);}
    resource.reload();
    requestAnimationFrame(()=>heading.current?.focus());
  }

  function search(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    setQuery(String(new FormData(event.currentTarget).get('query')??'').trim());
    setPage(0);
    resource.reload();
  }

  return <section id={id} className="medical-camp-register" aria-labelledby={id+'-heading'} data-ph-no-capture data-ph-no-record>
    <header className="arts-assets-heading">
      <h4 ref={heading} id={id+'-heading'} tabIndex={-1}>Attendance &amp; vaccinations</h4>
      {data?.canEdit&&<button type="button" ref={addButton} className="button primary" disabled={busy} onClick={event=>{
        trigger.current=event.currentTarget;setAdding(true);setNotice('');
      }}>Record attendance</button>}
    </header>
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={resource.reload}>Retry</button>
    </p>}
    {resource.loading&&<p className="arts-assets-message" role="status">Loading attendance…</p>}
    {data&&!data.canEdit&&<p className="medical-visit-meta">
      {camp.status==='cancelled'?'This camp was cancelled. Its register is read-only.':'Attendance opens when the camp starts.'}
    </p>}
    {notice&&<p role="status" className="arts-assets-message">{notice}</p>}
    {adding&&!draft&&data?.canEdit&&<div className="medical-editor">
      <MedicalStudentSearch workspaceId={workspaceId} campId={camp.id} campus={camp.campusId} inputRef={searchInput}
        onSelect={student=>setDraft({student})}/>
      <button type="button" onClick={closeEditor} className="button">Close student lookup</button>
    </div>}
    {adding&&draft&&data?.canEdit&&<AttendanceEditor key={draft.student.id} scope={scope} vaccinationCamp={camp.kind==='vaccination'} draft={draft}
      onClose={closeEditor} onSaved={saved}/>}
    {data&&<form className="arts-assets-filters medical-filters medical-camp-register-search" onSubmit={search}>
      <Field label="Search register"><input type="search" name="query" key={query} defaultValue={query}
        disabled={busy} placeholder="Name or admission number" maxLength={100} autoComplete="off"/></Field>
      <button type="submit" className="button" disabled={busy}>Search</button>
    </form>}
    {data&&!data.records.length&&!resource.loading&&<p className="arts-assets-message">
      {query?'No entries match this search.':'No attendance entries yet.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Camp attendance entries">
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h5>{record.name}</h5>
          {record.reference&&<p>Admission no. {record.reference}</p>}
          {record.status==='vaccinated'&&(record.vaccine||record.batch)&&<p>
            {[record.vaccine,record.batch&&'Batch '+record.batch].filter(Boolean).join(' · ')}
          </p>}
        </div>
        <div className="arts-asset-controls">
          <Badge tone={record.status==='vaccinated'?'sage':'neutral'}>{medicalAttendanceStatuses[record.status]}</Badge>
          {data.canEdit&&<button className="button" type="button" disabled={busy}
            aria-label={'Edit attendance for '+record.name} onClick={event=>{
              trigger.current=event.currentTarget;setDraft({student:record,record});setNotice('');
            }}>Edit entry</button>}
        </div>
        {draft?.record?.id===record.id&&data.canEdit&&<div className="medical-camp-row-editor">
          <AttendanceEditor key={record.id} scope={scope} vaccinationCamp={camp.kind==='vaccination'} draft={draft} onClose={closeEditor} onSaved={saved}/>
        </div>}
      </li>)}
    </ul>}
    {(page>0||data?.hasMore)&&<nav className="arts-assets-pagination" aria-label="Camp attendance pages">
      <button type="button" className="button" disabled={!page||busy} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data?.hasMore||busy||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </section>;
}

function AttendanceEditor({scope,draft,vaccinationCamp,onClose,onSaved}:{
  scope:{workspaceId:string;camp:string;campus:string};draft:Draft;vaccinationCamp:boolean;onClose:()=>void;onSaved:(status:MedicalAttendanceStatus)=>void;
}) {
  const heading=useId();
  const consent=useAcademicResource<{status:ConsentStatus}>(vaccinationCamp?endpoint+'?'+new URLSearchParams({
    ...scope,view:'consent',student:draft.student.id,
  }):undefined);
  const canRecordVaccine=draft.record?.status==='vaccinated'||consent.data?.status==='approved';
  const statusField=useRef<HTMLSelectElement>(null);
  const [status,setStatus]=useState<MedicalAttendanceStatus>(draft.record?.status??'attended');
  const [vaccine,setVaccine]=useState(draft.record?.vaccine??'');
  const [batch,setBatch]=useState(draft.record?.batch??'');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{statusField.current?.focus()},[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(saving||(status==='vaccinated'&&!canRecordVaccine))return;
    setSaving(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...scope,student:draft.student.id,revision:draft.record?.revision??0,status,
          vaccine:status==='vaccinated'?vaccine:'',batch:status==='vaccinated'?batch:''})});
      onSaved(status);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The attendance entry could not be saved.');
      setSaving(false);
      consent.reload();
    }
  }

  return <form className="medical-editor arts-asset-editor" aria-labelledby={heading} onSubmit={submit} autoComplete="off">
    <h5 id={heading}>{draft.record?'Edit attendance for ':'Record attendance for '}{draft.student.name}</h5>
    {draft.student.reference&&<p className="medical-visit-meta">Admission no. {draft.student.reference}</p>}
    {vaccinationCamp&&<div className="medical-visit-meta" aria-live="polite">
      <strong>Parent consent</strong>{' '}
      {consent.loading?'Checking…':consent.data?<Badge tone={consent.data.status==='approved'?'sage':'neutral'}>
        {consentLabels[consent.data.status]}</Badge>:consent.error}
      {' '}<button type="button" className="text-button" onClick={consent.reload} disabled={consent.loading||saving}>Refresh consent</button>
    </div>}
    <fieldset disabled={saving}>
      <Field label="Attendance status"><select ref={statusField} value={status}
        onChange={event=>setStatus(event.target.value as MedicalAttendanceStatus)}>
        <option value="attended">Attended</option>
        <option value="vaccinated" disabled={!canRecordVaccine}>Attended and vaccinated</option>
        {draft.record&&<option value="voided">Void incorrect entry</option>}
      </select></Field>
      {status==='vaccinated'&&<div className="arts-asset-fields medical-camp-fields">
        <Field label="Vaccine name (optional)"><input value={vaccine} maxLength={100} onChange={event=>setVaccine(event.target.value)}/></Field>
        <Field label="Batch or lot (optional)"><input value={batch} maxLength={64} onChange={event=>setBatch(event.target.value)}/></Field>
      </div>}
    </fieldset>
    {status==='voided'&&<p className="medical-visit-meta">The entry will be marked as voided in the register.</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={saving} onClick={onClose}>Cancel</button>
      <button type="submit" className="button primary" disabled={saving||(status==='vaccinated'&&!canRecordVaccine)}>
        {saving?'Saving…':status==='voided'?'Void entry':'Save attendance'}
      </button>
    </div>
  </form>;
}
