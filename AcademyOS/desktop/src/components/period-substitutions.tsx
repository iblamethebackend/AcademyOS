'use client';

import {useState,type FormEvent} from 'react';
import type {Timetable,TimetablePeriod} from '@/lib/academic-timetable';
import {validTaskDate} from '@/lib/staff-tasks';
import {Field,Modal} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './academic-loop.css';

const endpoint = '/api/staff/substitutions';
type SubstitutionDay = Timetable & {teachers:{id:string;name:string}[]};

export function PeriodSubstitutions({workspaceId,readonly=false}:{workspaceId:string;readonly?:boolean}){
  const [date,setDate] = useState('');
  const [editing,setEditing] = useState<TimetablePeriod>();
  const [selected,setSelected] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [saved,setSaved] = useState('');
  const query = new URLSearchParams({workspaceId});
  if(date)query.set('date',date);
  if(readonly)query.set('view','director');
  const resource = useAcademicResource<SubstitutionDay>(endpoint+'?'+query);
  const teachers = resource.data?.teachers ?? [];
  const choices = teachers.filter(teacher=>teacher.id!==editing?.teacherId);
  const current = editing?.cover?.teacherId ?? '';
  const changed = current!==selected;

  function edit(period:TimetablePeriod){
    setEditing(period);
    setSelected(period.cover?.teacherId??'');
    setError('');
    setSaved('');
  }

  async function save(event:FormEvent){
    event.preventDefault();
    if(busy||!editing||!changed)return;
    setBusy(true);
    setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,periodId:editing.id,revision:editing.revision,teacherId:selected||null,
      })});
      setSaved(selected?'Cover assigned.':'Cover removed.');
      setEditing(undefined);
      resource.reload();
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }

  return <section id="period-substitutions" className="staff-card academic-loop-panel" aria-labelledby="period-substitutions-title">
    <h2 id="period-substitutions-title">{readonly?'Cover assignments':'Substitutions'}</h2>
    <div className="academic-loop-toolbar">
      <label><span>Timetable date</span><input type="date" value={date||resource.data?.from||''} onChange={event=>{
        if(validTaskDate(event.target.value)){setDate(event.target.value);setSaved('');}
      }}/></label>
    </div>
    {saved&&<p role="status">{saved}</p>}
    {resource.loading&&<p role="status">Loading periods…</p>}
    {resource.error&&<p role="alert" className="error">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data&&!resource.data.periods.length&&<p>{readonly?'No cover assignments for this date.':'No periods scheduled for this date.'}</p>}
    {!!resource.data?.periods.length&&<ul className="academic-period-list">{resource.data.periods.map(period=><li key={period.id}>
      <span className="academic-period-time">{period.startsAt}–{period.endsAt}</span>
      <div className="academic-period-info">
        <strong>{period.className} · {period.subject}</strong>
        <small>{period.cover?'Scheduled for ':''}{period.teacherName}{period.room?' · '+period.room:''}</small>
        {period.cover&&<span>Covered by {period.cover.teacherName}</span>}
      </div>
      {!readonly&&<button className="button" type="button" onClick={()=>edit(period)}>
        {period.cover?'Change cover':'Assign cover'}
      </button>}
    </li>)}</ul>}
    {editing&&<Modal title={editing.cover?'Change cover':'Assign cover'} eyebrow={editing.className}
      onClose={()=>{if(!busy)setEditing(undefined)}} closeOnBackdrop={!busy}>
      <form className="modal-body" onSubmit={save} aria-busy={busy}>
        <p><strong>{editing.className} · {editing.subject}</strong><br/>{editing.date} · {editing.startsAt}–{editing.endsAt}</p>
        <Field label="Cover teacher">
          <select value={selected} disabled={busy} onChange={event=>{setSelected(event.target.value);setError('')}}>
            <option value="">{editing.cover?'Remove cover':'Choose a teacher'}</option>
            {current&&!choices.some(teacher=>teacher.id===current)&&<option value={current} disabled>{editing.cover!.teacherName} · Access inactive</option>}
            {choices.map(teacher=><option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
          </select>
        </Field>
        {!choices.length&&<p>There are no other teachers with active school access.</p>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button" disabled={busy} onClick={()=>setEditing(undefined)}>Cancel</button>
          <button className="button primary" disabled={busy||!changed}>{busy?'Saving…':current&&!selected?'Remove cover':'Save cover'}</button>
        </div>
      </form>
    </Modal>}
  </section>;
}
