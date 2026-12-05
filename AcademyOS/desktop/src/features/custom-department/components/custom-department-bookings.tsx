'use client';

import {useState,type FormEvent,type RefObject} from 'react';
import type {BookingResource,CustomBooking} from '@/features/custom-department/lib/custom-department';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest} from '@/shared/hooks/use-academic-resource';

const dateLabel=new Intl.DateTimeFormat('en-IN',{weekday:'short',year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});

export type BookingEditorState={
  id:string;campus:{id:string;name:string};today:string;resources:BookingResource[];booking?:CustomBooking;
};

export function BookingAgenda({bookings,today,canEdit,onCancel}:{
  bookings:CustomBooking[];today:string;canEdit:boolean;onCancel:(button:HTMLButtonElement,booking:CustomBooking)=>void;
}){
  const days=new Map<string,CustomBooking[]>();
  for(const booking of bookings){
    const day=days.get(booking.date)??[];
    day.push(booking);
    days.set(booking.date,day);
  }

  return <div className="custom-booking-agenda">
    {Array.from(days,([date,day])=><section key={date} aria-label={dateLabel.format(new Date(date))}>
      <h3>{date===today&&<>Today <span className="muted">· </span></>}
        <time dateTime={date}>{dateLabel.format(new Date(date))}</time></h3>
      <ul className="arts-assets-list">
        {day.map(booking=><li key={booking.id}>
          <p className="custom-booking-time"><time dateTime={booking.startsAt}>{booking.startsAt}</time>–<time dateTime={booking.endsAt}>{booking.endsAt}</time></p>
          <div className="custom-booking-details"><h4>{booking.title}</h4><p>{booking.resourceName}</p></div>
          {booking.canCancel&&<button type="button" className="button" disabled={!canEdit}
            aria-label={'Cancel booking for '+booking.title} onClick={event=>onCancel(event.currentTarget,booking)}>Cancel booking</button>}
        </li>)}
      </ul>
    </section>)}
  </div>;
}

export function BookingEditor({workspaceId,editor,endpoint,returnFocus,onClose,onSaved}:{
  workspaceId:string;editor:BookingEditorState;endpoint:string;returnFocus:RefObject<HTMLButtonElement|null>;
  onClose:()=>void;onSaved:()=>void;
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {booking,campus,id,resources,today}=editor;
  const cancelling=Boolean(booking);

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({...values,workspaceId,campusId:campus.id,id,action:cancelling?'cancel_booking':'book'})});
      onSaved();
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save the booking. Try again.');
      setBusy(false);
    }
  }

  return <Modal title={cancelling?'Cancel booking':'Book a slot'} eyebrow="" className="arts-asset-editor"
    returnFocus={returnFocus} closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{campus.name}</p>
        {booking?<p>Cancel <strong>{booking.title}</strong> for {booking.resourceName} on {dateLabel.format(new Date(booking.date))},
          { ' '}{booking.startsAt}–{booking.endsAt}? This frees the slot for someone else.</p>:<>
          <Field label="Resource"><select name="resourceId" required defaultValue={resources.length===1?resources[0].id:''}>
            <option value="" disabled>Choose a resource</option>
            {resources.map(resource=><option key={resource.id} value={resource.id}>{resource.name}</option>)}
          </select></Field>
          <Field label="Booking title"><input name="title" required maxLength={120} placeholder="e.g. Grade 8 rehearsal"/></Field>
          <Field label="Date"><input name="date" type="date" required min={today} max="2100-12-31" defaultValue={today}/></Field>
          <div className="custom-department-stock-fields">
            <Field label="Start time"><input name="startsAt" type="time" required/></Field>
            <Field label="End time"><input name="endsAt" type="time" required/></Field>
          </div>
          <p className="muted">Times use your school’s timezone.</p>
        </>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>{cancelling?'Keep booking':'Close'}</button>
          <button type="submit" className={cancelling?'button danger':'button primary'}>
            {busy?'Saving…':cancelling?'Confirm cancellation':'Confirm booking'}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
