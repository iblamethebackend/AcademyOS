'use client';

import {useState,type FormEvent} from 'react';
import type {Timetable,TimetablePeriod} from '@/features/academics/lib/academic-timetable';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/academics/styles/academic-loop.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/staff/substitutions';
type CoveragePeriod = TimetablePeriod & {teacherOnLeave:boolean;coverOnLeave:boolean};
type SubstitutionDay = Omit<Timetable,'periods'> & {
  periods:CoveragePeriod[];teachers:{id:string;name:string}[];coverageAvailable:boolean;
};
const needsCover=(period:CoveragePeriod)=>(period.teacherOnLeave&&!period.cover)||period.coverOnLeave;

export function PeriodSubstitutions({workspaceId,readonly=false}:{workspaceId:string;readonly?:boolean}){
  const [date,setDate] = useState('');
  const [editing,setEditing] = useState<CoveragePeriod>();
  const [onlyNeedsCover,setOnlyNeedsCover] = useState(false);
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
  const missing = resource.data?.periods.filter(needsCover) ?? [];
  const periods = onlyNeedsCover ? missing : (resource.data?.periods ?? []);

  function edit(period:CoveragePeriod){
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
    <h2 id="period-substitutions-title">{readonly?'Substitution coverage':'Substitutions'}</h2>
    <p>{readonly?'Periods that need a substitute teacher on the chosen day.':'Assign cover for periods whose teacher is away on the chosen day.'}</p>
    <div className="academic-loop-toolbar">
      <label><span>Timetable date</span><input type="date" value={date||resource.data?.from||''} onChange={event=>{
        if(validTaskDate(event.target.value)){setDate(event.target.value);setSaved('');}
      }}/></label>
      {resource.data?.coverageAvailable&&<label><span>Show periods</span>
        <select aria-label="Show periods" value={onlyNeedsCover?'needs':'all'} onChange={event=>setOnlyNeedsCover(event.target.value==='needs')}>
          <option value="all">All periods</option><option value="needs">Needs cover ({missing.length})</option>
        </select>
      </label>}
      <button type="button" className="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>
    </div>
    {saved&&<p role="status">{saved}</p>}
    {resource.loading&&<AppLoading label="Loading periods…"/>}
    {resource.error&&<p role="alert" className="error">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data&&!resource.data.coverageAvailable&&<p>Approved leave will appear after the school database is updated.</p>}
    {resource.data&&!periods.length&&<p>{onlyNeedsCover?'No periods need cover for this date.'
      :readonly?'No cover assignments or leave-related gaps for this date.':'No periods scheduled for this date.'}</p>}
    {!!periods.length&&<ul className="academic-period-list">{periods.map(period=><li key={period.id}>
      <span className="academic-period-time">{period.startsAt}–{period.endsAt}</span>
      <div className="academic-period-info">
        <strong>{period.className} · {period.subject}</strong>
        <small>{period.cover?'Scheduled for ':''}{period.teacherName}{period.room?' · '+period.room:''}</small>
        {period.cover&&<span>Covered by {period.cover.teacherName}</span>}
        {(period.teacherOnLeave||period.coverOnLeave)&&<div className="academic-period-actions">
          {period.teacherOnLeave&&<Badge tone="sand">Scheduled teacher on leave</Badge>}
          {period.coverOnLeave&&<Badge tone="rose">Cover teacher on leave</Badge>}
          {needsCover(period)&&<Badge tone="rose">Needs cover</Badge>}
        </div>}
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
            {current&&!choices.some(teacher=>teacher.id===current)&&<option value={current} disabled>
              {editing.cover!.teacherName} · {editing.coverOnLeave?'On approved leave':'Access inactive'}
            </option>}
            {choices.map(teacher=><option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}
          </select>
        </Field>
        {!choices.length&&<p>There are no other eligible teachers for this date.</p>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button" disabled={busy} onClick={()=>setEditing(undefined)}>Cancel</button>
          <button className="button primary" disabled={busy||!changed}>{busy?'Saving…':current&&!selected?'Remove cover':'Save cover'}</button>
        </div>
      </form>
    </Modal>}
  </section>;
}
