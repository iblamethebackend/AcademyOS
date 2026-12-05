'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import {
  careerGuidanceEndpoint as endpoint,careerGuidanceParticipantLimit,
  type CareerGuidanceClass,type CareerGuidancePage,type CareerGuidanceSession,type CareerGuidanceStudent,
} from '@/features/counselling/lib/counselling';
import {CounsellingError,CounsellingPages,counsellingDateLabel,counsellingUrl,saveCounselling} from './counselling-controls';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

function sessionTime(session: CareerGuidanceSession) {
  return counsellingDateLabel(session.sessionOn)+' at '+session.startsAt;
}

export function CounsellingCareerGuidance({workspaceId}:{workspaceId:string}) {
  const [page,setPage] = useState(0);
  const [editor,setEditor] = useState<string>();
  const [selected,setSelected] = useState<CareerGuidanceSession>();
  const [message,setMessage] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const scheduleButton = useRef<HTMLButtonElement>(null);
  const resource = useAcademicResource<CareerGuidancePage<CareerGuidanceSession>>(
    counsellingUrl(endpoint,workspaceId,{page:String(page)}));

  function changed(text: string) {
    setEditor(undefined);
    setSelected(undefined);
    setPage(0);
    setMessage(text);
    resource.reload();
  }

  return <section className="counselling-workspace" aria-labelledby="career-guidance-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading">
      <div><h3 id="career-guidance-title">Upcoming career guidance</h3><p>Classes 9–12 · School local time</p></div>
      <button ref={scheduleButton} type="button" className="button primary"
        onClick={()=>{setMessage('');setEditor(crypto.randomUUID())}}>Schedule career guidance</button>
    </header>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {message&&<p role="status" className="counselling-message">{message}</p>}
    {resource.loading&&<p role="status" className="counselling-message">Loading career guidance sessions…</p>}
    {resource.data?.records.length===0&&<p className="counselling-message">No career guidance sessions are scheduled.</p>}
    {!!resource.data?.records.length&&<ul className="counselling-rows" aria-label="Upcoming career guidance sessions">
      {resource.data.records.map(session=><li className="counselling-row" key={session.id}>
        <div><h3>{session.topic}</h3>
          <p><time dateTime={session.sessionOn+'T'+session.startsAt}>{sessionTime(session)}</time></p>
          <p>{session.className}{session.campusName&&' · '+session.campusName}</p>
        </div>
        <div className="counselling-actions">
          <span className="counselling-status">{session.participants} {session.participants===1?'student':'students'}</span>
          <button type="button" className="button" aria-label={'View participants for '+session.topic}
            onClick={event=>{opener.current=event.currentTarget;setMessage('');setSelected(session)}}>View participants</button>
        </div>
      </li>)}
    </ul>}
    <div className="counselling-actions">
      <CounsellingPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading} onChange={setPage}/>
      {resource.data&&<button type="button" className="button" onClick={resource.reload}>Refresh schedule</button>}
    </div>
    {editor&&<Modal title="Schedule career guidance" eyebrow="" className="counselling-dialog"
      onClose={()=>setEditor(undefined)} returnFocus={scheduleButton}>
      <ScheduleCareerGuidance workspaceId={workspaceId} id={editor} onSaved={()=>changed('Career guidance session scheduled.')}/>
    </Modal>}
    {selected&&<Modal title="Career guidance participants" eyebrow="" className="counselling-dialog"
      onClose={()=>setSelected(undefined)} returnFocus={opener}>
      <CareerGuidanceParticipants workspaceId={workspaceId} session={selected} onCancelled={()=>changed('Career guidance session cancelled.')}/>
    </Modal>}
  </section>;
}

function ScheduleCareerGuidance({workspaceId,id,onSaved}:{workspaceId:string;id:string;onSaved:()=>void}) {
  const classFieldId = useId();
  const [classId,setClass] = useState('');
  const [selection,setSelection] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const classes = useAcademicResource<CareerGuidancePage<CareerGuidanceClass>>(counsellingUrl(endpoint,workspaceId,{view:'classes'}));
  const students = useAcademicResource<CareerGuidancePage<CareerGuidanceStudent>>(classId
    ? counsellingUrl(endpoint,workspaceId,{view:'students',classId}) : undefined);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||!students.data||!selection.length) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id,action:'schedule',classId,students:selection,
        topic:form.get('topic'),sessionOn:form.get('sessionOn'),startsAt:form.get('startsAt')});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The career guidance session could not be scheduled.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="counselling-form" autoComplete="off" onSubmit={save} data-ph-no-capture data-ph-no-record>
    <CounsellingError error={classes.error} retry={classes.reload}/>
    {classes.loading&&<AppLoading label="Loading eligible classes…"/>}
    {classes.data?.records.length===0&&<p>No students in Classes 9–12 are currently assigned to your caseload.</p>}
    {!!classes.data?.records.length&&<>
      <fieldset disabled={busy}>
        <label>Topic<input name="topic" type="text" maxLength={120} required/></label>
        <div className="counselling-field">
          <label htmlFor={classFieldId}>Class</label>
          <select id={classFieldId} value={classId} required onChange={event=>{setClass(event.target.value);setSelection([]);setError('')}}>
            <option value="">Choose a class</option>
            {classes.data.records.map(entry=><option key={entry.id} value={entry.id}>
              {entry.name}{entry.campusName?' · '+entry.campusName:''}
            </option>)}
          </select>
        </div>
        <div className="counselling-field-pair">
          <label>Date<input type="date" name="sessionOn" min={classes.data.today} defaultValue={classes.data.today} required/></label>
          <label>Start time<input type="time" name="startsAt" required/></label>
        </div>
      </fieldset>
      <CounsellingError error={students.error} retry={students.reload}/>
      {students.loading&&<AppLoading label="Loading students in your caseload…"/>}
      {students.data&&<fieldset className="counselling-choice-group" disabled={busy}>
        <legend>Students in your caseload</legend>
        <div className="counselling-checkboxes">
          {students.data.records.map(student=>{
            const checked = selection.includes(student.id);
            return <label key={student.id}>
              <input type="checkbox" checked={checked} disabled={!checked&&selection.length>=careerGuidanceParticipantLimit}
                onChange={event=>setSelection(event.target.checked?[...selection,student.id]:selection.filter(id=>id!==student.id))}/>
              <span>{student.name}{student.reference?' ('+student.reference+')':''}</span>
            </label>;
          })}
        </div>
        <p className="counselling-message">{selection.length} selected{selection.length>=careerGuidanceParticipantLimit?' · Session limit reached':''}</p>
      </fieldset>}
      <CounsellingError error={error}/>
      <div><button className="button primary" disabled={busy||!students.data||!selection.length}>
        {busy?'Scheduling…':'Schedule session'}
      </button></div>
    </>}
  </form>;
}

function CareerGuidanceParticipants({workspaceId,session,onCancelled}:{workspaceId:string;session:CareerGuidanceSession;onCancelled:()=>void}) {
  const students = useAcademicResource<CareerGuidancePage<CareerGuidanceStudent>>(
    counsellingUrl(endpoint,workspaceId,{view:'participants',id:session.id}));
  const [confirm,setConfirm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,id:session.id,action:'cancel'});
      onCancelled();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The session could not be cancelled.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={students.error} retry={students.reload}/>
    {students.loading&&<AppLoading label="Opening the private participant list…"/>}
    {students.data&&<>
      <div><h3 className="counselling-header">{session.topic}</h3><p>{session.className} · {sessionTime(session)}</p></div>
      <ul className="counselling-rows" aria-label="Students scheduled for this session">
        {students.data.records.map(student=><li className="counselling-row" key={student.id}>
          <span>{student.name}{student.reference?' ('+student.reference+')':''}</span>
        </li>)}
      </ul>
      <CounsellingError error={error}/>
      {confirm ? <div className="counselling-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>setConfirm(false)}>Keep session</button>
        <button type="button" className="button danger" disabled={busy} onClick={()=>void cancel()}>
          {busy?'Cancelling…':'Confirm cancellation'}
        </button>
      </div> : <div><button type="button" className="button" onClick={()=>setConfirm(true)}>Cancel session</button></div>}
    </>}
  </div>;
}
