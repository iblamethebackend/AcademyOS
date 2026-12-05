'use client';

import {timeZoneName} from '@/shared/lib/time-zone-name';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import type {CalendarExam} from '@/features/exams/lib/exam-datesheets';
import {CalendarPermissionSlipDialog} from './calendar-permission-slips';
import type {CalendarMeeting} from '@/features/communications/lib/parent-teacher-meetings';
import {firstCalendarMonth,lastCalendarMonth,parseCalendarEvent,schoolCalendarKinds,
  type CalendarEventInput,type SchoolCalendarData,type SchoolCalendarEvent} from '@/features/academics/lib/school-calendar';
import {dateLabel} from '@/shared/lib/dates';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './school-calendar.css';

const staffEndpoint='/api/staff/school-calendar';
const monthFormat={month:'long',year:'numeric'} as const;
const dateFormat={day:'numeric',month:'short',year:'numeric'} as const;
const weekdayFormat={weekday:'long',day:'numeric',month:'long',year:'numeric'} as const;
const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const;

type CalendarProps = ({workspaceId:string;manage?:boolean;link?:never} | {link:string;workspaceId?:never;manage?:never}) & {refresh?:number};
type AgendaItem={id:string;date:string;title:string;label:string;event?:SchoolCalendarEvent;exam?:CalendarExam;meeting?:CalendarMeeting};
type Editor={id:string;revision:number;initial:CalendarEventInput};

function shiftMonth(month:string,offset:number) {
  const date=new Date(month+'-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.toISOString().slice(0,7);
}

function calendarWeeks(month:string) {
  const offset=(new Date(month+'-01T12:00:00Z').getUTCDay()+6)%7;
  const lastDay=Number(shiftSchoolDate(shiftMonth(month,1)+'-01',-1).slice(-2));
  return Array.from({length:Math.ceil((offset+lastDay)/7)},(_,week)=>
    Array.from({length:7},(_,weekday)=>{
      const day=week*7+weekday-offset+1;
      return day<1||day>lastDay ? null : month+'-'+String(day).padStart(2,'0');
    }),
  );
}

function monthAgenda(data:SchoolCalendarData) {
  const days=new Map<string,AgendaItem[]>();
  const items:AgendaItem[]=[
    {id:'academic-start',title:'Academic year begins',label:'Academic year',date:data.academic.start??''},
    {id:'academic-end',title:'Academic year ends',label:'Academic year',date:data.academic.end??''},
    ...data.holidays.map(holiday=>({id:'holiday-'+holiday.id,title:holiday.name,label:'Holiday',date:holiday.date})),
    ...data.events.map(event=>({id:event.id,title:event.title,label:schoolCalendarKinds[event.kind],date:event.date,event})),
    ...(data.exams??[]).map(exam=>({id:'exam-'+exam.id,title:exam.title,label:'Exam',date:exam.date,exam})),
    ...(data.meetings??[]).map(meeting=>({id:'ptm-'+meeting.id,title:'Parent–teacher meeting',label:'Confirmed',date:meeting.date,meeting})),
  ];
  const start=(item:AgendaItem)=>item.meeting?.startsAt??item.exam?.startsAt??item.event?.startsAt??'';
  items.filter(item=>item.date.startsWith(data.month)).sort((a,b)=>a.date.localeCompare(b.date)||
    start(a).localeCompare(start(b))).forEach(item=>{
    const day=days.get(item.date)??[];
    day.push(item);
    days.set(item.date,day);
  });
  return days;
}

export function SchoolCalendar({workspaceId,manage,link,refresh}:CalendarProps) {
  const request=useAcademicRequest();
  const heading=useId();
  const [month,setMonth]=useState<string>();
  const [selectedDate,setSelectedDate]=useState<string>();
  const [editor,setEditor]=useState<Editor>();
  const [permissionEvent,setPermissionEvent]=useState<SchoolCalendarEvent>();
  const [timed,setTimed]=useState(false);
  const [confirmCancel,setConfirmCancel]=useState(false);
  const [busy,setBusy]=useState(false);
  const [formError,setFormError]=useState('');
  const [message,setMessage]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const params=new URLSearchParams(link?{link}:{workspaceId:workspaceId!,view:manage?'director':'staff'});
  if (month) params.set('month',month);
  const resource=useAcademicResource<SchoolCalendarData>(
    (link?'/api/family/school-calendar':staffEndpoint)+'?'+params,true,
  );
  const {data,reload}=resource;
  useEffect(()=>{if(refresh)reload()},[refresh,reload]);
  const activeMonth=month??data?.month;
  const todayMonth=data?.today.slice(0,7);
  const days=data?monthAgenda(data):new Map<string,AgendaItem[]>();
  const agenda=selectedDate?new Map([[selectedDate,days.get(selectedDate)??[]]]):days;

  function navigate(nextMonth?:string) {
    setMonth(nextMonth);
    setSelectedDate(undefined);
  }

  function openEditor(button:HTMLButtonElement,event?:SchoolCalendarEvent) {
    if (!data) return;
    trigger.current=button;
    setTimed(Boolean(event?.startsAt));
    setConfirmCancel(false);
    setFormError('');
    setMessage('');
    setEditor(event?{id:event.id,revision:event.revision,initial:event}:{
      id:crypto.randomUUID(),revision:0,
      initial:{title:'',kind:'event',campusId:null,date:selectedDate??(data.month===todayMonth?data.today:data.month+'-01'),
        startsAt:null,endsAt:null,location:'',details:''},
    });
  }

  async function save(action:'save'|'cancel',event:CalendarEventInput|null) {
    if (!editor||busy||!manage||!workspaceId) return;
    setBusy(true);
    setFormError('');
    try {
      await request(staffEndpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({workspaceId,id:editor.id,action,expectedRevision:editor.revision,event}),
      });
      if (event&&event.date.slice(0,7)!==data?.month) navigate(event.date.slice(0,7));
      else if (event&&selectedDate&&selectedDate!==event.date) setSelectedDate(event.date);
      setMessage(action==='cancel'?'Event cancelled.':editor.revision?'Event updated.':'Event added to the calendar.');
      setEditor(undefined);
      resource.reload();
    } catch (error) {
      setFormError(error instanceof Error&&error.name!=='TimeoutError'?error.message:'The event could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function closeEditor() {
    if (busy) return;
    setEditor(undefined);
    if (formError) resource.reload();
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmCancel) return;
    const fields=new FormData(event.currentTarget);
    const next=parseCalendarEvent({
      title:fields.get('title'),kind:fields.get('kind'),campusId:fields.get('campus')||null,date:fields.get('date'),
      startsAt:timed?fields.get('startsAt'):null,endsAt:timed?fields.get('endsAt'):null,
      location:fields.get('location'),details:fields.get('details'),
    });
    if (!next) {setFormError('Check the event details. Timed events need an end time after the start.');return}
    void save('save',next);
  }

  return <section className="school-calendar" id="school-calendar" aria-labelledby={heading}>
    <header className="school-calendar-heading">
      <div>
        <h2 id={heading}>School calendar</h2>
        {data&&(data.academic.name||data.academic.start||data.academic.end)&&<p className="school-calendar-year">
          <strong>{data.academic.name||'Academic year'}</strong>
          {data.academic.start&&<time dateTime={data.academic.start}>{dateLabel(data.academic.start,dateFormat)}</time>}
          {data.academic.start&&data.academic.end&&<span aria-hidden="true">–</span>}
          {data.academic.end&&<time dateTime={data.academic.end}>{dateLabel(data.academic.end,dateFormat)}</time>}
        </p>}
      </div>
      {manage&&<button className="button primary" type="button" disabled={!data}
        onClick={event=>openEditor(event.currentTarget)}><Plus size={16} aria-hidden="true"/> Add event</button>}
    </header>
    {message&&<p role="status" className="school-calendar-feedback">{message}</p>}
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={resource.reload}>Retry</button>
    </p>}
    {activeMonth&&<div className="school-calendar-month">
      <h3 aria-live="polite">{dateLabel(activeMonth+'-01',monthFormat)}</h3>
      <nav className="school-calendar-controls" aria-label="Calendar months">
        <button className="button" type="button" aria-label="Previous month" disabled={activeMonth===firstCalendarMonth}
          onClick={()=>navigate(shiftMonth(activeMonth,-1))}><ChevronLeft size={16} aria-hidden="true"/></button>
        <button className="button" type="button" disabled={activeMonth===todayMonth} onClick={()=>navigate()}>Today</button>
        <button className="button" type="button" aria-label="Next month" disabled={activeMonth===lastCalendarMonth}
          onClick={()=>navigate(shiftMonth(activeMonth,1))}><ChevronRight size={16} aria-hidden="true"/></button>
      </nav>
    </div>}
    {resource.loading&&<p role="status" className="school-calendar-feedback">Loading calendar…</p>}
    {data&&<div className="school-calendar-body">
      <table className="school-calendar-grid" aria-label={dateLabel(data.month+'-01',monthFormat)}>
        <thead><tr>{weekdays.map(day=><th key={day} scope="col" aria-label={day}>{day.slice(0,3)}</th>)}</tr></thead>
        <tbody>{calendarWeeks(data.month).map((week,index)=><tr key={index}>{week.map((date,column)=>{
          const count=date?days.get(date)?.length??0:0;
          return <td key={column} data-today={date===data.today} data-selected={Boolean(date&&date===selectedDate)}>
            {date&&(count>0?<button type="button" aria-pressed={date===selectedDate}
              aria-current={date===data.today?'date':undefined}
              aria-label={dateLabel(date,weekdayFormat)+', '+count+' '+(count===1?'entry':'entries')}
              onClick={()=>setSelectedDate(previous=>previous===date?undefined:date)}>
              {Number(date.slice(-2))}<span className="school-calendar-dot" aria-hidden="true"/>
            </button>:<span aria-current={date===data.today?'date':undefined}>{Number(date.slice(-2))}</span>)}
          </td>;
        })}</tr>)}</tbody>
      </table>
      <div className="school-calendar-agenda">
        <div className="school-calendar-agenda-heading">
          <h3 aria-live="polite">{selectedDate?dateLabel(selectedDate,weekdayFormat):'Month agenda'}</h3>
          {selectedDate&&<button type="button" className="button" onClick={()=>setSelectedDate(undefined)}>Show full month</button>}
        </div>
        {agenda.size>0&&[...agenda.values()].some(items=>items.length)?<ol className="school-calendar-days">
          {[...agenda.entries()].map(([date,items])=>items.length>0&&<li key={date}>
            {!selectedDate&&<h4><time dateTime={date}>{dateLabel(date,{weekday:'short',day:'numeric',month:'short'})}</time></h4>}
            <ul>{items.map(item=><li className="school-calendar-entry" key={item.id}>
              <div>
                <strong>{item.title}</strong>
                {item.meeting?<p>{item.meeting.startsAt}–{item.meeting.endsAt} · {item.meeting.className}
                  {item.meeting.participant&&<> · {item.meeting.participant}</>}
                  {item.meeting.location&&<> · {item.meeting.location}</>}</p>:item.exam?<p>{item.exam.startsAt}–{item.exam.endsAt} · {item.exam.subject} · {item.exam.className} · {item.exam.campusName}
                  {item.exam.room&&<> · {item.exam.room}</>}</p>:<>
                  <p>{item.event?.startsAt?item.event.startsAt+'–'+item.event.endsAt:'All day'}
                    {item.event?.campusName&&<> · {item.event.campusName}</>}
                    {item.event&&item.event.campusId===null&&<> · Whole school</>}</p>
                  {item.event?.location&&<p>{item.event.location}</p>}
                </>}
                {item.event?.details&&<p className="school-calendar-details">{item.event.details}</p>}
              </div>
              <div className="school-calendar-entry-actions">
                <Badge tone="neutral">{item.label}</Badge>
                {manage&&item.event&&<button className="button" type="button" aria-label={'Edit '+item.title}
                  onClick={event=>openEditor(event.currentTarget,item.event)}>Edit</button>}
                {manage&&item.event?.kind==='event'&&<button className="button" type="button"
                  aria-label={'Permission slip for '+item.title} onClick={event=>{
                    trigger.current=event.currentTarget;
                    setPermissionEvent(item.event);
                  }}>Permission slip</button>}
              </div>
            </li>)}</ul>
          </li>)}
        </ol>:<p className="school-calendar-feedback">{selectedDate?'Nothing is scheduled for this day.':'No events or holidays this month.'}</p>}
        {(data.events.some(event=>event.startsAt)||!!data.exams?.length||!!data.meetings?.length)&&<small className="school-calendar-zone">Times shown in {timeZoneName(data.timezone)}.</small>}
      </div>
    </div>}
    {permissionEvent&&workspaceId&&manage&&<CalendarPermissionSlipDialog workspaceId={workspaceId} event={permissionEvent.id}
      title={permissionEvent.title} returnFocus={trigger} onClose={()=>setPermissionEvent(undefined)}/>}
    {editor&&data&&<Modal title={editor.revision?'Edit event':'Add event'} eyebrow="" className="school-calendar-dialog"
      closeOnBackdrop={!busy} returnFocus={trigger} onClose={closeEditor}>
      <form className="modal-body school-calendar-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <Field label="Event title"><input autoFocus name="title" defaultValue={editor.initial.title} required minLength={3} maxLength={120}/></Field>
          <div className="school-calendar-fields">
            <Field label="Event type"><select name="kind" defaultValue={editor.initial.kind}>
              <option value="event">School event</option>
              <option value="staff_meeting">Staff meeting (staff only)</option>
            </select></Field>
            <Field label="Campus"><select name="campus" defaultValue={editor.initial.campusId??''}>
              <option value="">Whole school</option>
              {editor.initial.campusId&&!data.campuses.some(campus=>campus.id===editor.initial.campusId)&&
                <option value={editor.initial.campusId}>Former campus</option>}
              {data.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
            </select></Field>
          </div>
          <Field label="Date"><input name="date" type="date" min={firstCalendarMonth+'-01'} max={lastCalendarMonth+'-31'}
            defaultValue={editor.initial.date} required/></Field>
          <label className="school-calendar-time-check"><input type="checkbox" checked={timed} onChange={event=>setTimed(event.target.checked)}/>Set start and end times</label>
          {timed&&<div className="school-calendar-fields">
            <Field label="Start time"><input name="startsAt" type="time" defaultValue={editor.initial.startsAt??''} required/></Field>
            <Field label="End time"><input name="endsAt" type="time" defaultValue={editor.initial.endsAt??''} required/></Field>
          </div>}
          <Field label="Location"><input name="location" defaultValue={editor.initial.location} maxLength={120}/></Field>
          <Field label="Details"><textarea name="details" rows={3} defaultValue={editor.initial.details} maxLength={1000}/></Field>
        </fieldset>
        {formError&&<p role="alert" className="error">{formError}</p>}
        {confirmCancel&&<div className="school-calendar-cancel">
          <p>Cancel “{editor.initial.title}”? It will disappear from everyone’s calendar.</p>
          <div className="form-actions">
            <button className="button" type="button" disabled={busy} onClick={()=>setConfirmCancel(false)}>Keep event</button>
            <button className="button danger" type="button" disabled={busy} onClick={()=>void save('cancel',null)}>Confirm cancellation</button>
          </div>
        </div>}
        {!confirmCancel&&<div className="form-actions">
          {editor.revision>0&&<button className="button" type="button" disabled={busy} onClick={()=>setConfirmCancel(true)}>Cancel event</button>}
          <button className="button" type="button" disabled={busy} onClick={closeEditor}>Close</button>
          <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':'Save event'}</button>
        </div>}
      </form>
    </Modal>}
  </section>;
}
