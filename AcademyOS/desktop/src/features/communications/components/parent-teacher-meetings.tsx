'use client';

import {useRef,useState,type FormEvent} from 'react';
import {CalendarClock,Plus} from 'lucide-react';
import {parseMeetingSlot,type MeetingSlot,type MeetingSlotInput,type MeetingSlots,type TeacherMeetingSlots} from '@/features/communications/lib/parent-teacher-meetings';
import {lastCalendarMonth} from '@/features/academics/lib/school-calendar';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './parent-teacher-meetings.css';
import {AppEmpty,AppLoading} from '@/shared/ui/workspace-data';

type MeetingProps={workspaceId:string;link?:never;onChanged?:never}|{link:string;workspaceId?:never;onChanged:()=>void};
type Decision={action:'book'|'cancel'|'close';slot:MeetingSlot};
const dateFormat={weekday:'short',day:'numeric',month:'short',year:'numeric'} as const;

export function ParentTeacherMeetings({workspaceId,link,onChanged}:MeetingProps) {
  const [page,setPage]=useState(0);
  const [draft,setDraft]=useState('');
  const [decision,setDecision]=useState<Decision>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const endpoint=link?'/api/family/ptm':'/api/teacher/ptm';
  const identity:Record<string,string>=link?{link}:{workspaceId:workspaceId!};
  const params=new URLSearchParams({...identity,page:String(page)});
  const resource=useAcademicResource<MeetingSlots|TeacherMeetingSlots>(endpoint+'?'+params,true);
  const data=resource.data;
  const teacherData=data&&'classes' in data?data:undefined;
  const decisionTitle=decision?.action==='book'?'Book meeting':decision?.action==='cancel'||decision?.slot.booked?'Cancel meeting':'Close slot';

  function begin(button:HTMLButtonElement) {
    trigger.current=button;
    setError('');
    setMessage('');
  }

  function close() {
    if (saving) return;
    setDraft('');
    setDecision(undefined);
    if (error) resource.reload();
  }

  async function submit(action:'open'|Decision['action'],id:string,expectedRevision:number,slot?:MeetingSlotInput) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({...identity,action,id,expectedRevision,slot}),
      });
      if (action==='open') setPage(0);
      if (action==='close'&&page>0&&data?.slots.length===1) setPage(page-1);
      setMessage(action==='open'?'Meeting slot opened.':action==='book'?'Meeting booked.':
        action==='cancel'||decision?.slot.booked?'Meeting cancelled.':'Slot closed.');
      setDraft('');
      setDecision(undefined);
      resource.reload();
      onChanged?.();
    } catch (caught) {
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'The meeting could not be saved. Try again.');
    } finally {setSaving(false)}
  }

  function openSlot(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const slot=parseMeetingSlot(Object.fromEntries(new FormData(event.currentTarget)));
    if (!slot) {setError('Choose a class, date and end time after the start.');return}
    void submit('open',draft,0,slot);
  }

  return <section className="ptm-panel" id="parent-teacher-meetings" aria-labelledby="ptm-title">
    <header className="ptm-heading">
      <h2 id="ptm-title">Parent–teacher meetings</h2>
      {!!teacherData?.classes.length&&<button className="button primary" type="button" onClick={event=>{
        begin(event.currentTarget);setDraft(crypto.randomUUID());
      }}><Plus size={16} aria-hidden="true"/> Open slot</button>}
    </header>
    {message&&<p role="status">{message}</p>}
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button className="text-button" type="button" onClick={resource.reload}>Retry</button>
    </p>}
    {resource.loading&&<AppLoading label="Loading meeting slots…"/>}
    {data&&(data.slots.length>0?<>
      <p className="ptm-timezone">Times shown in {data.timezone.replaceAll('_',' ')}.</p>
      <ul className="ptm-slots">{data.slots.map(slot=>{
        const action=link?(slot.booked?'cancel':'book'):'close';
        const label=action==='book'?'Book':slot.booked?'Cancel meeting':'Close slot';
        return <li key={slot.id}>
          <div className="ptm-time">
            <time dateTime={slot.date}>{dateLabel(slot.date,dateFormat)}</time>
            <span>{slot.startsAt}–{slot.endsAt}</span>
          </div>
          <div>
            <div className="ptm-slot-heading">
              <strong>{slot.className}</strong>
              <Badge tone="neutral">{slot.booked?'Booked':'Available'}</Badge>
            </div>
            {slot.studentName&&<p>{slot.studentName}</p>}
            {slot.teacherName&&<p>{slot.teacherName}</p>}
            {slot.location&&<p>{slot.location}</p>}
          </div>
          <button className={'button'+(action==='book'?' primary':'')} type="button" aria-haspopup="dialog"
            aria-label={label+' on '+dateLabel(slot.date,dateFormat)+' at '+slot.startsAt}
            onClick={event=>{begin(event.currentTarget);setDecision({action,slot})}}>{label}</button>
        </li>;
      })}</ul>
    </>:<AppEmpty compact icon={CalendarClock} title={page>0?'No meeting slots on this page':teacherData?
      (teacherData.classes.length?'No meeting slots open':'Only class teachers open meeting slots'):'No meeting times open yet'}>
      {page>0?'Go back a page to see earlier slots.':teacherData?
      (teacherData.classes.length?'Open a slot and parents of your class can book it from their family portal.':'Slots open for the class you lead as class teacher.'):
      'When the class teacher opens meeting times, you can book one here.'}</AppEmpty>)}
    {(page>0||data?.hasMore)&&<nav className="ptm-pages" aria-label="Meeting slot pages">
      <button className="button" type="button" disabled={resource.loading||page===0} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={resource.loading||!data?.hasMore||page>=10000}
        onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
    {draft&&teacherData&&<Modal title="Open meeting slot" eyebrow="" className="ptm-dialog"
      closeOnBackdrop={!saving} returnFocus={trigger} onClose={close}>
      <form className="modal-body ptm-form" onSubmit={openSlot}>
        <fieldset disabled={saving}>
          <Field label="Class"><select name="classId" required defaultValue={teacherData.classes.length===1?teacherData.classes[0].id:''}>
            <option value="" disabled>Select class</option>
            {teacherData.classes.map(cls=><option key={cls.id} value={cls.id}>{cls.name}</option>)}
          </select></Field>
          <Field label="Date"><input name="date" type="date" min={teacherData.today} max={lastCalendarMonth+'-31'}
            defaultValue={teacherData.today} required/></Field>
          <div className="ptm-form-times">
            <Field label="Start time"><input name="startsAt" type="time" required/></Field>
            <Field label="End time"><input name="endsAt" type="time" required/></Field>
          </div>
          <Field label="Location"><input name="location" maxLength={120}/></Field>
        </fieldset>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={close}>Close</button>
          <button className="button primary" type="submit" disabled={saving}>{saving?'Saving…':'Open slot for parents'}</button>
        </div>
      </form>
    </Modal>}
    {decision&&<Modal title={decisionTitle} eyebrow="" className="ptm-dialog"
      closeOnBackdrop={!saving} returnFocus={trigger} onClose={close}>
      <div className="modal-body">
        <h3>{decision.slot.className}</h3>
        <p>{dateLabel(decision.slot.date,dateFormat)} · {decision.slot.startsAt}–{decision.slot.endsAt}</p>
        {decision.slot.location&&<p>{decision.slot.location}</p>}
        <p>{decision.action==='book'?'Your meeting will appear on your calendar and the teacher’s calendar.':
          decision.action==='cancel'?'This slot will become available for booking again.':
          decision.slot.booked?'The meeting will be removed from both calendars.':'Parents will no longer be able to book this slot.'}</p>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={close}>Go back</button>
          <button className={'button '+(decision.action==='book'?'primary':'danger')} type="button" disabled={saving}
            onClick={()=>void submit(decision.action,decision.slot.id,decision.slot.revision)}>
            {saving?'Saving…':decision.action==='book'?'Confirm booking':
              decision.action==='close'&&!decision.slot.booked?'Confirm close':'Confirm cancellation'}
          </button>
        </div>
      </div>
    </Modal>}
  </section>;
}
