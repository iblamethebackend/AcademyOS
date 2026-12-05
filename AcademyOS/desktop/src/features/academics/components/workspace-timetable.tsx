'use client';

import {useState,type FormEvent} from 'react';
import {periodTeacherSubjects,validatePeriod,type PeriodDetails,type Timetable,type TimetablePeriod} from '@/features/academics/lib/academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import type {State} from '@/features/school-setup/lib/model';
import {validTaskDate} from '@/shared/lib/dates';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {useSetup} from '@/features/school-setup/components/setup-context';
import {Empty,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource,useSampleAcademicData} from '@/shared/hooks/use-academic-resource';
import '@/features/academics/styles/academic-loop.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/workspace/timetable';
const emptyPeriod = (date:string):PeriodDetails=>({date,classId:'',teacherId:'',subject:'',startsAt:'',endsAt:'',room:''});

export function WorkspaceTimetable(){
  const request=useAcademicRequest();
  const sample=useSampleAcademicData();
  const {workspaceId,cloud,state,saving,storageError,notify} = useSetup();
  const [date,setDate] = useState('');
  const [editor,setEditor] = useState<{period?:TimetablePeriod;date:string}>();
  const [remove,setRemove] = useState<TimetablePeriod>();
  const [removing,setRemoving] = useState(false);
  const [removeError,setRemoveError] = useState('');
  const params = new URLSearchParams({workspaceId:workspaceId ?? ''});
  if (date) params.set('date',date);
  const resource = useAcademicResource<Timetable>(workspaceId ? endpoint+'?'+params : undefined);
  const selectedDate = date || resource.data?.from || '';
  const blocked = saving || storageError;
  function saved(message:string,newDate?:string){
    setEditor(undefined);
    setRemove(undefined);
    if(newDate)setDate(newDate);
    resource.reload();
    notify(message);
  }
  async function deletePeriod(event:FormEvent){
    event.preventDefault();
    if (!remove || removing || !workspaceId) return;
    setRemoving(true);
    setRemoveError('');
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,periodId:remove.id,revision:remove.revision,operation:'delete'})});
      saved('Period removed.');
    } catch (error) {
      setRemoveError((error as Error).message);
    } finally {
      setRemoving(false);
    }
  }
  if (!cloud&&!sample) return <Empty title="Connect a school workspace" body="A connected school can schedule periods for its classes and teachers."/>;
  return <section className="ws-panel academic-loop-panel" aria-label="School timetable">
    <div className="academic-loop-toolbar">
      <label><span>Timetable date</span><input type="date" value={selectedDate} onChange={event=>{
        if(validTaskDate(event.target.value))setDate(event.target.value);
      }}/></label>
      <button type="button" className="button primary" disabled={blocked||!selectedDate||resource.loading} onClick={()=>setEditor({date:selectedDate})}>
        <Icon name="plus" size={16}/>Add period
      </button>
    </div>
    {resource.loading&&<AppLoading label="Loading periods…"/>}
    {resource.error&&<p className="error" role="alert">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data&&(!resource.data.periods.length
      ?<Empty title="No periods scheduled" body="Add a period for an assigned class and teacher."/>
      :<ul className="academic-period-list">{resource.data.periods.map(period=><li key={period.id}>
        <span className="academic-period-time">{period.startsAt}–{period.endsAt}</span>
        <div className="academic-period-info"><strong>{period.className} · {period.subject}</strong>
          <small>{period.teacherName}{period.room?' · '+period.room:''}</small>
          {period.cover&&<small>Cover assigned by the front office</small>}</div>
        <div className="academic-period-actions">
          <button type="button" className="button" disabled={blocked} onClick={()=>setEditor({period,date:period.date})}>Edit period</button>
          <button type="button" className="text-button danger-text" disabled={blocked} onClick={()=>{setRemove(period);setRemoveError('')}}>Remove period</button>
        </div>
      </li>)}</ul>)}
    {editor&&workspaceId&&<PeriodEditor state={state} workspaceId={workspaceId} {...editor}
      onClose={()=>setEditor(undefined)} onSaved={newDate=>saved(editor.period?'Period updated.':'Period added.',newDate)}/>}
    {remove&&<Modal title="Remove period" eyebrow={remove.className} onClose={()=>{if(!removing)setRemove(undefined)}} closeOnBackdrop={!removing}>
      <form className="modal-body" onSubmit={deletePeriod}>
        <p>Remove {remove.subject} at {remove.startsAt} on {remove.date}?</p>
        {removeError&&<p className="error" role="alert">{removeError}</p>}
        <div className="form-actions"><button type="button" className="button" disabled={removing} onClick={()=>setRemove(undefined)}>Cancel</button>
          <button className="button danger" disabled={removing}>{removing?'Removing…':'Remove period'}</button></div>
      </form>
    </Modal>}
  </section>;
}

function PeriodEditor({state,workspaceId,period,date,onClose,onSaved}:{
  state:State;workspaceId:string;period?:TimetablePeriod;date:string;onClose:()=>void;onSaved:(date:string)=>void;
}){
  const request=useAcademicRequest();
  const [draft,setDraft] = useState<PeriodDetails>(period ?? emptyPeriod(date));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const classes = state.classes ?? [];
  const eligibleTeachers = state.members.filter(member=>periodTeacherSubjects(state,draft.classId,member.id).length);
  const subjects = periodTeacherSubjects(state,draft.classId,draft.teacherId);

  function change(partial:Partial<PeriodDetails>){
    setDraft(current=>({...current,...partial}));
    setError('');
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(busy)return;
    let details:PeriodDetails;
    try { details=validatePeriod(state,draft); }
    catch(error){setError((error as Error).message);return;}
    setBusy(true);
    setError('');
    try{
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,periodId:period?.id??null,revision:period?.revision??0,operation:'save',details,
      })});
      onSaved(details.date);
    }catch(error){setError((error as Error).message);setBusy(false);}
  }
  return <Modal title={period?'Edit period':'Add period'} eyebrow="School timetable" onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save} aria-busy={busy}>
      {!classes.length&&<p>Set up a class and assign a teacher under People &amp; invitations.</p>}
      <div className="form-grid">
        <Field label="Date"><input type="date" required value={draft.date} disabled={busy} onChange={event=>change({date:event.target.value})}/></Field>
        <Field label="Class"><select required value={draft.classId} disabled={busy} onChange={event=>{
          const schoolClass=classes.find(item=>item.id===event.target.value);
          change({classId:event.target.value,teacherId:'',subject:'',room:schoolClass?.room??''});
        }}><option value="">Choose a class</option>{classes.map(item=><option key={item.id} value={item.id}>{schoolClassName(item)}</option>)}</select></Field>
        <Field label="Teacher"><select required value={draft.teacherId} disabled={busy||!eligibleTeachers.length} onChange={event=>change({teacherId:event.target.value,subject:''})}>
          <option value="">{draft.classId&&!eligibleTeachers.length?'No subject teacher assigned':'Choose a teacher'}</option>
          {eligibleTeachers.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}
        </select></Field>
        <Field label="Subject"><select required value={draft.subject} disabled={busy||!subjects.length} onChange={event=>change({subject:event.target.value})}>
          <option value="">Choose a subject</option>{subjects.map(subject=><option key={subject}>{subject}</option>)}
        </select></Field>
        <Field label="Starts at"><input type="time" required value={draft.startsAt} disabled={busy} onChange={event=>change({startsAt:event.target.value})}/></Field>
        <Field label="Ends at"><input type="time" required value={draft.endsAt} disabled={busy} onChange={event=>change({endsAt:event.target.value})}/></Field>
        <Field label="Room (optional)"><input maxLength={60} value={draft.room} disabled={busy} onChange={event=>change({room:event.target.value})}/></Field>
      </div>
      {draft.classId&&!eligibleTeachers.length&&<p>Assign a subject teacher under People &amp; invitations → Classes &amp; rosters.</p>}
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" disabled={busy||!draft.classId||!draft.teacherId||!draft.subject}>{busy?'Saving…':'Save period'}</button></div>
    </form>
  </Modal>;
}
