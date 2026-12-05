import {timeZoneName} from '@/shared/lib/time-zone-name';
import { AppLoading } from '@/shared/ui/workspace-data';
import type {FormEvent} from 'react';
import {
  admissionAppointmentKinds,admissionAppointmentOutcomes,
  type AdmissionAppointment,type AdmissionAppointmentCandidate,type AdmissionAppointmentKind,type AdmissionAppointmentQueue,
} from '@/features/admissions/lib/admissions';
import {dateLabel} from '@/features/teacher/lib/model';
import {Field,Modal} from '@/shared/ui/primitives';

type AppointmentDetails = Omit<AdmissionAppointment,'outcome'|'notes'>;
export type AppointmentEdit = {
  action:'schedule_appointment'|'record_appointment_outcome';
  record:AdmissionAppointmentCandidate;
} & ({appointment:AppointmentDetails;kinds?:never} | {appointment?:never;kinds:AdmissionAppointmentKind[]});

export type AppointmentPeriod = 'upcoming'|'outcomes_due';

export function AppointmentTime({startsAt}:{startsAt:string}) {
  return <time dateTime={startsAt}>{dateLabel(startsAt.slice(0,10),{day:'numeric',month:'short',year:'numeric'})} · {startsAt.slice(11,16)}</time>;
}

export function AdmissionsAppointments({queue,timezone,period,page,onPeriod,onPage,choose}:{
  queue:{data?:AdmissionAppointmentQueue;loading:boolean;error?:string;reload:()=>void};
  timezone:string;period:AppointmentPeriod;page:number;
  onPeriod:(period:AppointmentPeriod)=>void;onPage:(page:number)=>void;choose:(edit:AppointmentEdit)=>void;
}) {
  const due = period==='outcomes_due';
  const data = queue.data;
  return <section className="admissions-appointments" aria-labelledby="admissions-appointments-title">
    <div className="admissions-heading">
      <div>
        <h3 id="admissions-appointments-title">Appointments</h3>
        <small>Interviews and entrance tests · times in {timeZoneName(timezone)}</small>
      </div>
      <Field label="Appointment view">
        <select value={period} onChange={event=>onPeriod(event.target.value as AppointmentPeriod)}>
          <option value="upcoming">Upcoming</option>
          <option value="outcomes_due">Awaiting outcome</option>
        </select>
      </Field>
    </div>
    {queue.loading && <AppLoading label="Loading appointments…"/>}
    {queue.error && <p role="alert">{queue.error} <button type="button" className="text-button" onClick={queue.reload}>Retry</button></p>}
    {data && (data.records.length ? <ul className="admissions-appointment-list">
      {data.records.map(({application,...appointment})=><li key={appointment.id}>
        <div>
          <strong>{application.student_name}</strong>
          <span>{application.grade} · {admissionAppointmentKinds[appointment.kind]}</span>
          <span><AppointmentTime startsAt={appointment.starts_at}/>{appointment.location && <> · {appointment.location}</>}</span>
        </div>
        <button type="button" className="button" onClick={()=>choose({
          action:due?'record_appointment_outcome':'schedule_appointment',record:application,appointment,
        })}>{due?'Record outcome':'Reschedule'}</button>
      </li>)}
    </ul> : <p>{due?'No appointments awaiting an outcome.':'No upcoming appointments. Schedule one from an applied application.'}</p>)}
    {data && (page>0 || data.hasMore) && <div className="admissions-actions">
      <button type="button" className="button" disabled={!page} onClick={()=>onPage(page-1)}>Previous appointments</button>
      <span>Page {page+1}</span>
      <button type="button" className="button" disabled={!data.hasMore} onClick={()=>onPage(page+1)}>Next appointments</button>
    </div>}
  </section>;
}

export function AdmissionAppointmentForm({edit,timezone,busy,error,save,close,reload}:{
  edit:AppointmentEdit;timezone:string;busy:boolean;error:string;
  save:(event:FormEvent<HTMLFormElement>)=>void;close:()=>void;reload:()=>void;
}) {
  const {appointment,kinds} = edit;
  const scheduling = edit.action==='schedule_appointment';
  const title = scheduling
    ? appointment?'Reschedule appointment':'Schedule an interview or test'
    : appointment?'Record appointment outcome':'Record a past interview or test';
  return <Modal title={title} eyebrow="" onClose={close} closeOnBackdrop={!busy}>
    <form className="modal-body admissions-form" onSubmit={save}>
      <p><strong>{edit.record.student_name}</strong> · {edit.record.grade}</p>
      <fieldset disabled={busy}>
        {appointment ? <p>{admissionAppointmentKinds[appointment.kind]} · <AppointmentTime startsAt={appointment.starts_at}/></p>
          : <Field label="Appointment type">
            <select name="kind" defaultValue={kinds?.length===1?kinds[0]:''} required>
              <option value="">Choose a type</option>
              {kinds?.map(kind=><option key={kind} value={kind}>{admissionAppointmentKinds[kind]}</option>)}
            </select>
          </Field>}
        {(scheduling || !appointment) && <>
          <Field label="Appointment date and time" hint={`School time zone · ${timeZoneName(timezone)}`}>
            <input type="datetime-local" name="startsAt" defaultValue={appointment?.starts_at.slice(0,16)} required/>
          </Field>
          <Field label="Location or meeting details (optional)"><input name="location" maxLength={160} defaultValue={appointment?.location}/></Field>
        </>}
        {!scheduling && <>
          <Field label="Outcome">
            <select name="outcome" defaultValue="" required>
              <option value="">Choose an outcome</option>
              {Object.entries(admissionAppointmentOutcomes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Outcome notes (optional)"><textarea name="notes" rows={3} maxLength={1000}/></Field>
        </>}
      </fieldset>
      {error && <p role="alert" className="error">{error} <button className="text-button" type="button" onClick={reload}>Reload applications</button></p>}
      <div className="form-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>
          {busy?'Saving…':scheduling?'Save appointment':'Save outcome'}
        </button>
      </div>
    </form>
  </Modal>;
}
