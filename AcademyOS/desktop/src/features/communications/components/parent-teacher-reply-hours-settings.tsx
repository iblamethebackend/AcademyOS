'use client';

import {useState,type FormEvent} from 'react';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {
  readParentTeacherReplyHours, replyDays, replyHoursLabel, type ParentTeacherReplyHours,
} from '@/features/communications/lib/parent-teacher-messages';
import {useSetup} from '@/features/school-setup/components/setup-context';
import {Field,SectionTitle} from '@/shared/ui/primitives';
import './parent-teacher-reply-hours-settings.css';

export function ParentTeacherReplyHoursSettings() {
  const {state,update,saving,storageError} = useSetup();
  const [draft,setDraft] = useState<ParentTeacherReplyHours|null>(null);
  const [showError,setShowError] = useState(false);
  const hours = readParentTeacherReplyHours(state.parentTeacherReplyHours);
  const schedule = readParentTeacherReplyHours(draft);
  const timezone = academicTimezone(state).replaceAll('_',' ');
  const blocked = Boolean(saving || storageError);

  function startEditing() {
    setShowError(false);
    setDraft(hours ?? {days:replyDays.filter(day=>state.academic.week.includes(day)),startsAt:'',endsAt:''});
  }

  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    if (!schedule) {
      setShowError(true);
      return;
    }
    if (JSON.stringify(hours) !== JSON.stringify(schedule))
      update(current=>({...current,parentTeacherReplyHours:schedule}),'Parent–teacher reply hours saved.',false);
    setDraft(null);
  }

  return <section className="card form-card reply-hours-settings" aria-label="Parent–teacher reply hours">
    <SectionTitle title="Parent–teacher reply hours" description="Set when families can expect a reply.">
      {!draft && <button type="button" className="button" disabled={blocked} onClick={startEditing}>Edit reply hours</button>}
    </SectionTitle>
    {!draft ? <div className="reply-hours-summary">
      <strong>{hours ? replyHoursLabel(hours) : 'Reply hours haven’t been set'}</strong>
      <p className="muted">School timezone {timezone}</p>
    </div> : <form onSubmit={save} noValidate>
      <fieldset className="reply-hours-days" disabled={blocked}>
        <legend>Reply days</legend>
        <div>
          {replyDays.map(day=><label key={day}>
            <input type="checkbox" checked={draft.days.includes(day)} onChange={event=>{
              const days = event.target.checked ? [...draft.days,day] : draft.days.filter(selected=>selected!==day);
              setDraft({...draft,days});
            }}/>
            <span>{day}</span>
          </label>)}
        </div>
      </fieldset>
      <div className="reply-hours-times">
        <Field label="Start time">
          <input type="time" value={draft.startsAt} disabled={blocked} required onChange={event=>setDraft({...draft,startsAt:event.target.value})}/>
        </Field>
        <Field label="End time">
          <input type="time" value={draft.endsAt} disabled={blocked} required onChange={event=>setDraft({...draft,endsAt:event.target.value})}/>
        </Field>
      </div>
      <p className="muted">Times use the school timezone ({timezone}).</p>
      {showError && !schedule && <p role="alert" className="error">Choose at least one reply day and an end time after the start time.</p>}
      <div className="reply-hours-actions">
        <button type="submit" className="button primary" disabled={blocked}>Save reply hours</button>
        <button type="button" className="button" disabled={blocked} onClick={()=>setDraft(null)}>Cancel</button>
        {hours && <button type="button" className="text-button" disabled={blocked} onClick={()=>{
          update(current=>({...current,parentTeacherReplyHours:null}),'Parent–teacher reply hours cleared.',false);
          setDraft(null);
        }}>Clear reply hours</button>}
      </div>
    </form>}
  </section>;
}
