'use client';

import {useState,type FormEvent} from 'react';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import type {Rehearsal,RehearsalAction,RehearsalWeek} from '@/features/arts/lib/performing-arts';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {dateLabel} from '@/features/teacher/lib/model';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {RehearsalEnsembleFields} from './performing-arts-ensembles';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/performing-arts/rehearsals';
const labels:Record<RehearsalAction,[title:string,submit:string,success:string]> = {
  add_room:['Add rehearsal room','Add room','Rehearsal room added.'],
  schedule:['Schedule rehearsal','Schedule rehearsal','Rehearsal scheduled.'],
  reschedule:['Edit rehearsal','Save changes','Rehearsal updated.'],
  cancel:['Cancel rehearsal','Cancel rehearsal','Rehearsal cancelled.'],
};
const dayLabel=(day:string)=>dateLabel(day,{weekday:'long',day:'numeric',month:'long'});
type Editor = {id:string;action:RehearsalAction;record?:Rehearsal};

export function PerformingArtsRehearsals({workspaceId}:{workspaceId:string}) {
  const [date,setDate]=useState('');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const params=new URLSearchParams({workspaceId,page:String(page),...(date?{date}:{}),...(campus?{campus}:{})});
  const resource=useAcademicResource<RehearsalWeek>(endpoint+'?'+params,true);
  const week=resource.data;
  const rooms=new Map(week?.rooms.map(room=>[room.id,room]));
  const campuses=new Map(week?.campuses.map(item=>[item.id,item.name]));
  const days=new Map<string,Rehearsal[]>();
  for (const record of week?.records ?? []) {
    const slots=days.get(record.date) ?? [];
    slots.push(record);days.set(record.date,slots);
  }


  function showDate(next:string) {
    setDate(next);setPage(0);setMessage('');
  }

  function open(action:RehearsalAction,record?:Rehearsal) {
    setError('');setEditor({action,id:record?.id ?? crypto.randomUUID(),record});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setMessage('');setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,workspaceId,id:editor.id,action:editor.action,revision:editor.record?.revision,
      })});
      if (typeof fields.date==='string') {
        showDate(fields.date);
        if (campus && rooms.get(String(fields.roomId))?.campusId!==campus) setCampus('');
      }
      setMessage(labels[editor.action][2]);setEditor(undefined);resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The rehearsal change could not be saved.');
    } finally {setBusy(false)}
  }

  return <section id="performing-arts-rehearsals" className="arts-assets arts-rehearsals" aria-labelledby="arts-rehearsals-title">
    <header className="arts-assets-heading">
      <div><h2 id="arts-rehearsals-title">Rehearsal schedule</h2><p>Book rooms for music, dance, and drama rehearsals.</p></div>
      {!!week?.campuses.length && <div className="arts-asset-controls">
        <button className="button" type="button" onClick={()=>open('add_room')}>Add room</button>
        {!!week.rooms.length && <button className="button primary" type="button" onClick={()=>open('schedule')}>Schedule rehearsal</button>}
      </div>}
    </header>
    <div className="arts-assets-filters arts-rehearsal-toolbar">
      <div className="arts-rehearsal-week-controls">
        <button className="button" type="button" aria-label="Previous week" disabled={!week}
          onClick={()=>week&&showDate(shiftSchoolDate(week.from,-7))}><Icon name="chevron" size={16}/></button>
        <label><span>Week containing</span><input type="date" value={date || week?.today || ''} onChange={event=>{
          if (validTaskDate(event.target.value)) showDate(event.target.value);
        }}/></label>
        <button className="button" type="button" aria-label="Next week" disabled={!week}
          onClick={()=>week&&showDate(shiftSchoolDate(week.from,7))}><Icon name="chevron" size={16}/></button>
      </div>
      {week && (week.today<week.from||week.today>week.through) &&
        <button type="button" className="text-button" onClick={()=>showDate('')}>This week</button>}
      {!!week?.campuses.length && <select aria-label="Rehearsal campus" value={campus}
        onChange={event=>{setCampus(event.target.value);setPage(0);setMessage('')}}>
        <option value="">All assigned campuses</option>
        {week.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>}
    </div>
    <AppToast message={message||undefined}/>
    {resource.loading && !week&&<AppLoading label="Loading rehearsals…"/>}
    {resource.error && <AppError message={<>{resource.error}{campus && <> <button type="button" className="text-button"
        onClick={()=>{setCampus('');setPage(0)}}>Clear campus filter</button></>}</>} onRetry={resource.reload}/>}
    {week && <>
      <div className="arts-rehearsal-week">
        <strong>{dateLabel(week.from)}–{dateLabel(week.through,{day:'numeric',month:'short',year:'numeric'})}</strong>
        {!!week.rooms.length && <details>
          <summary>Rehearsal rooms ({week.rooms.length})</summary>
          <ul>{week.rooms.map(room=><li key={room.id}>{room.name} · {campuses.get(room.campusId)}</li>)}</ul>
        </details>}
      </div>
      {!days.size && <p className="arts-assets-message">{!week.campuses.length?'Ask your School Admin to assign you to a campus.'
        : !week.rooms.length?'Add a rehearsal room to start booking sessions.':'No rehearsals this week.'}</p>}
      {[...days].map(([day,records])=><div className="arts-rehearsal-day" key={day}>
        <h3>{dayLabel(day)}{day===week.today?' · Today':''}</h3>
        <ul className="arts-assets-list" aria-label={'Rehearsals for '+dayLabel(day)}>
          {records.map(record=>{
            const room=rooms.get(record.roomId);
            return <li className="arts-asset-row arts-rehearsal-row" key={record.id}>
              <span className="arts-rehearsal-time">{record.startsAt}–{record.endsAt}</span>
              <div className="arts-asset-main">
                <h4>{record.title}</h4>
                <p>{[record.group,room?.name,room&&campuses.get(room.campusId)].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="arts-asset-controls">
                {record.cancelled ? <Badge tone="neutral">Cancelled</Badge> : record.date>=week.today && <>
                  <button className="button" type="button" onClick={()=>open('reschedule',record)}>Edit rehearsal</button>
                  <button className="text-button" type="button" onClick={()=>open('cancel',record)}>Cancel rehearsal</button>
                </>}
              </div>
            </li>;
          })}
        </ul>
      </div>)}
    </>}
    {(page>0||week?.hasMore) && <div className="arts-assets-pagination">
      <button className="button" type="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={!week?.hasMore||resource.loading||page>=10000} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
    {editor && week && <RehearsalEditor key={editor.action+editor.id} workspaceId={workspaceId} editor={editor} week={week} date={date} campus={campus}
      busy={busy} error={error} onSave={save} onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function RehearsalEditor({workspaceId,editor,week,date,campus,busy,error,onSave,onClose}:{
  workspaceId:string;editor:Editor;week:RehearsalWeek;date:string;campus:string;busy:boolean;error:string;
  onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,record}=editor;
  const [title,submit]=labels[action];
  const preferred=week.rooms.filter(room=>!campus||room.campusId===campus);
  const defaultRoom=record?.roomId ?? (preferred.length===1?preferred[0].id:'');
  const [roomId,setRoomId]=useState(defaultRoom);
  const [groupLabel,setGroupLabel]=useState(record?.group ?? '');
  const roomCampus=week.rooms.find(room=>room.id===roomId)?.campusId;
  const currentCampus=week.rooms.find(room=>room.id===record?.roomId)?.campusId;
  const currentEnsemble=record?.ensembleId && currentCampus===roomCampus?{id:record.ensembleId,name:record.group}:undefined;
  const defaultDate=record?.date ?? (date>=week.today?date:week.today);
  const roomName=week.rooms.find(room=>room.id===record?.roomId)?.name;
  return <Modal title={title} eyebrow="" className="arts-asset-editor" onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {action==='add_room' ? <>
          <Field label="Room name"><input name="name" required maxLength={80} placeholder="e.g. Music room"/></Field>
          <Field label="Campus"><select name="campusId" defaultValue={campus || (week.campuses.length===1?week.campuses[0].id:'')} required>
            <option value="">Select a campus</option>
            {week.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
        </> : action==='cancel' && record ? <>
          <p className="arts-asset-context"><strong>{record.title}</strong> · {roomName} · {dayLabel(record.date)} · {record.startsAt}–{record.endsAt}</p>
          <p className="arts-asset-context">Cancelling releases this room for another booking.</p>
        </> : <>
          <Field label="Rehearsal title"><input name="title" required maxLength={120} defaultValue={record?.title} placeholder="e.g. Annual day rehearsal"/></Field>
          <Field label="Room"><select name="roomId" required value={roomId} onChange={event=>setRoomId(event.target.value)}>
            <option value="">Select a room</option>
            {week.rooms.map(room=><option key={room.id} value={room.id}>
              {room.name} · {week.campuses.find(item=>item.id===room.campusId)?.name}
            </option>)}
          </select></Field>
          <RehearsalEnsembleFields key={roomCampus} workspaceId={workspaceId} campusId={roomCampus} current={currentEnsemble}
            groupLabel={groupLabel} setGroupLabel={setGroupLabel}/>
          <Field label="Rehearsal date"><input name="date" type="date" required min={week.today} defaultValue={defaultDate}/></Field>
          <div className="arts-asset-fields">
            <Field label="Start time"><input name="startsAt" type="time" required defaultValue={record?.startsAt}/></Field>
            <Field label="End time"><input name="endsAt" type="time" required defaultValue={record?.endsAt}/></Field>
          </div>
        </>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="arts-asset-form-actions">
        <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':submit}</button>
      </div>
    </form>
  </Modal>;
}
