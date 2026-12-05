'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {bookingActivities,roomActivities,roomKinds,sportsCalendarChanged,venueKinds,type SportsBooking,type SportsBookingAction,type SportsCalendar} from '@/features/sports/lib/sports-pe';
import {dateLabel} from '@/features/teacher/lib/model';
import {saveSports,SportsError,sportsUrl} from './sports-pe';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';

type Editor =
  | {action:'register_venue'|'book_venue';id:string}
  | {action:'edit_booking'|'cancel_booking';id:string;booking:SportsBooking};
type Campus = SportsCalendar['campuses'][number];

const titles:Record<SportsBookingAction,string>={
  register_venue:'Register venue',book_venue:'Book venue',edit_booking:'Edit booking',cancel_booking:'Cancel booking',
};

const feedback:Record<SportsBookingAction,string>={
  register_venue:'Venue registered.',book_venue:'Venue booked.',edit_booking:'Booking updated.',cancel_booking:'Booking cancelled.',
};

export function SportsBookings({workspaceId,readOnly=false,facilities=false}:{workspaceId:string;readOnly?:boolean;facilities?:boolean}) {
  const [campus,setCampus]=useState<Campus>();
  const [date,setDate]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const resource=useAcademicResource<SportsCalendar>(sportsUrl(workspaceId,facilities?(readOnly?'director_rooms':'facilities_bookings'):(readOnly?'director_bookings':'bookings'),{
    page:String(page),...(date?{date}:{}),...(campus?{campus:campus.id}:{}),
  }),true);
  const {data,reload}=resource;
  const sectionId=facilities?'facilities-bookings':'sports-bookings';
  const day=date||data?.day||'';
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  useEffect(()=>{
    function refresh(event:Event) {
      if (event instanceof CustomEvent && event.detail===workspaceId) reload();
    }
    window.addEventListener(sportsCalendarChanged,refresh);
    return ()=>window.removeEventListener(sportsCalendarChanged,refresh);
  },[workspaceId,reload]);

  function selectDate(next:string) {
    setDate(next);setPage(0);setMessage('');
  }

  return <section id={sectionId} className="arts-assets" aria-labelledby={sectionId+'-title'}>
    <header className="arts-assets-heading">
      <div><h2 id={sectionId+'-title'}>{facilities?'Hall and room bookings':'Ground and court bookings'}</h2>
        <p>{facilities?'Reserve campus spaces for events, meetings, and maintenance.':'See reservations and fixtures at registered venues.'}</p></div>
      {!readOnly && !!data?.campuses.length && <div className="arts-asset-controls">
        <button type="button" className="button" onClick={()=>setEditor({action:'register_venue',id:crypto.randomUUID()})}>{facilities?'Register hall or room':'Register venue'}</button>
        <button type="button" className="button primary" disabled={!data.venues.length}
          onClick={()=>setEditor({action:'book_venue',id:crypto.randomUUID()})}>{facilities?'Book a space':'Book venue'}</button>
      </div>}
    </header>
    <div className="arts-assets-filters">
      <div className="sports-booking-date">
        <button className="button sports-day-arrow" type="button" aria-label="Previous day" disabled={!day}
          onClick={()=>selectDate(shiftSchoolDate(day,-1))}><ChevronLeft size={16} aria-hidden="true"/></button>
        <input type="date" aria-label="Booking date" value={day} onChange={event=>selectDate(event.target.value)}/>
        <button className="button sports-day-arrow" type="button" aria-label="Next day" disabled={!day}
          onClick={()=>selectDate(shiftSchoolDate(day,1))}><ChevronRight size={16} aria-hidden="true"/></button>
        <button className="text-button" type="button" onClick={()=>selectDate('')}>Today</button>
      </div>
      <select aria-label="Booking campus" value={campus?.id??''} onChange={event=>{
        setCampus(campusOptions.find(item=>item.id===event.target.value));setPage(0);setMessage('');
      }}>
        <option value="">{readOnly?'All campuses':'All assigned campuses'}</option>
        {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    <AppToast message={message||undefined}/>
    <SportsError error={resource.error} reload={reload}/>
    {resource.loading && !data&&<AppLoading label="Loading bookings…"/>}
    {data && <>
      {data.records.length>0?<ul className="arts-assets-list" aria-label={'Venue schedule for '+dateLabel(data.day)}>
        {data.records.map(slot=>{
          const roomBooking=Object.hasOwn(roomActivities,slot.activity);
          return <li key={slot.activity+slot.id} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{slot.venue}</h3>
            <p>{campusNames.get(slot.campusId)} · <span className="sports-time">{slot.startsAt}–{slot.endsAt}</span></p>
            {slot.title && <p>{slot.title}</p>}
          </div>
          <div className="arts-asset-controls">
            <Badge tone={slot.activity==='maintenance'?'sand':'neutral'}>
              {slot.activity==='fixture'?'Fixture':roomBooking!==facilities?'Reserved by '+(roomBooking?'Facilities':'Sports & PE'):
                ({...bookingActivities,...roomActivities})[slot.activity]}
            </Badge>
            {!readOnly && slot.activity!=='fixture' && roomBooking===facilities && <>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'edit_booking',id:slot.id,booking:slot})}>Edit booking</button>
              <button type="button" className="text-button" onClick={()=>setEditor({action:'cancel_booking',id:slot.id,booking:slot})}>Cancel booking</button>
            </>}
          </div>
        </li>})}
      </ul>:<p className="arts-assets-message">{data.venues.length?'No reservations or fixtures for '+dateLabel(data.day)+'.'
        :!data.campuses.length&&!readOnly?'Ask your School Admin to assign you to a campus.'
        :readOnly?'No venues registered for the selected campuses.'
        :facilities?'Register a hall or room to start taking bookings.':'Register a ground, court, or indoor space to start taking bookings.'}</p>}
      <Pagination page={page} hasMore={data.hasMore} onChange={setPage} loading={resource.loading}/>
      {data.venues.length>0 && <details className="sports-venue-list">
        <summary>Registered venues ({data.venues.length})</summary>
        <ul className="arts-assets-list">
          {data.venues.map(venue=><li key={venue.id}><strong>{venue.name}</strong><span>{campusNames.get(venue.campusId)} · {venueKinds[venue.kind]}</span></li>)}
        </ul>
      </details>}
    </>}
    {editor && data && <BookingEditor key={editor.id+editor.action} editor={editor} workspaceId={workspaceId} data={data}
      campusId={campus?.id} facilities={facilities} onClose={()=>setEditor(undefined)} onSaved={savedDate=>{
        setEditor(undefined);
        if (savedDate) selectDate(savedDate);
        window.dispatchEvent(new CustomEvent(sportsCalendarChanged,{detail:workspaceId}));
        if (editor.action==='cancel_booking' && page>0 && data.records.length===1) setPage(page-1);
        setMessage(feedback[editor.action]);
      }}/>}
  </section>;
}

function BookingEditor({editor,workspaceId,data,campusId,facilities,onClose,onSaved}:{
  editor:Editor;workspaceId:string;data:SportsCalendar;campusId?:string;facilities:boolean;onClose:()=>void;onSaved:(date?:string)=>void;
}) {
  const {action,id}=editor;
  const title=facilities&&action==='register_venue'?'Register hall or room':facilities&&action==='book_venue'?'Book a space':titles[action];
  const booking='booking' in editor?editor.booking:undefined;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const venues=data.venues.filter(venue=>!booking||venue.campusId===booking.campusId);
  const registering=action==='register_venue';
  const cancelling=action==='cancel_booking';

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);setError('');
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    try {
      await saveSports(workspaceId,action,id,{...fields,revision:booking?.revision,...(facilities?{department:'facilities'}:{})});
      onSaved(typeof fields.date==='string'?fields.date:undefined);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The booking change could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor"
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        {registering?<>
          <Field label="Venue name"><input name="name" required maxLength={100} placeholder={facilities?'e.g. Assembly hall':'e.g. Main ground'}/></Field>
          <Field label="Campus"><select name="campusId" required defaultValue={campusId??(data.campuses.length===1?data.campuses[0].id:'')}>
            <option value="">Choose a campus</option>
            {data.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>
          <Field label="Venue type"><select name="kind">
            {Object.entries(facilities?roomKinds:venueKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
        </>:cancelling?<p>Release {booking?.venue} on {booking&&dateLabel(booking.date)} from {booking?.startsAt} to {booking?.endsAt}?</p>:<>
          <Field label="Booking title"><input name="title" required maxLength={100} defaultValue={booking?.title??''} placeholder={facilities?'e.g. Staff meeting':'e.g. Football practice'}/></Field>
          <Field label="Venue"><select name="venueId" required defaultValue={booking?.venueId??(venues.length===1?venues[0].id:'')}>
            <option value="">Choose a venue</option>
            {venues.map(venue=><option key={venue.id} value={venue.id}>
              {venue.name} · {data.campuses.find(campus=>campus.id===venue.campusId)?.name}
            </option>)}
          </select></Field>
          <Field label="Activity"><select name="activity" defaultValue={booking?.activity??(facilities?'school_event':'pe')}>
            {Object.entries(facilities?roomActivities:bookingActivities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Date"><input type="date" name="date" required defaultValue={booking?.date??data.day}/></Field>
          <div className="arts-asset-fields">
            <Field label="Start time"><input type="time" name="startsAt" required defaultValue={booking?.startsAt}/></Field>
            <Field label="End time"><input type="time" name="endsAt" required defaultValue={booking?.endsAt}/></Field>
          </div>
        </>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>
          {busy?'Saving…':action==='edit_booking'?'Save changes':title}
        </button>
      </div>
    </form>
  </Modal>;
}
