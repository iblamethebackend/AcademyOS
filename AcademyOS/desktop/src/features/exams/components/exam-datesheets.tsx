'use client';

import {timeZoneName} from '@/shared/lib/time-zone-name';
import {useRef,useState,type FormEvent} from 'react';
import {Plus} from 'lucide-react';
import {examStatuses,parseExam,type ExamDatesheet as Datesheet,type ExamInput,type ExamPeriod,type ExamSession} from '@/features/exams/lib/exam-datesheets';
import {firstCalendarMonth,lastCalendarMonth} from '@/features/academics/lib/school-calendar';
import {dateLabel} from '@/shared/lib/dates';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './exam-datesheets.css';
import {AppError,AppLoading,AppSection,AppToast} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/exam-datesheets';
const longDate={day:'numeric',month:'short',year:'numeric'} as const;
type Editor={id:string;revision:number;initial:ExamInput;published:boolean};
type Decision={action:'publish'|'cancel';exam:ExamSession};

export function ExamDatesheets({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const [period,setPeriod]=useState<ExamPeriod>('upcoming');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [decision,setDecision]=useState<Decision>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const params=new URLSearchParams({workspaceId,period,page:String(page)});
  if (campus) params.set('campus',campus);
  const resource=useAcademicResource<Datesheet>(endpoint+'?'+params,true);
  const data=resource.data;
  const decisionTitle=decision?.action==='publish'?'Publish exam':'Cancel exam';

  function begin(button:HTMLButtonElement) {
    trigger.current=button;
    setError('');
    setMessage('');
  }

  function openEditor(button:HTMLButtonElement,exam?:ExamSession) {
    if (!data) return;
    begin(button);
    const campusId=campus||data.classes[0]?.campusId||'';
    setEditor(exam?{id:exam.id,revision:exam.revision,initial:exam,published:exam.status==='published'}:{
      id:crypto.randomUUID(),revision:0,published:false,
      initial:{campusId,classId:'',title:'',subject:'',date:data.today,startsAt:'',endsAt:'',room:''},
    });
  }

  function close() {
    if (busy) return;
    setEditor(undefined);
    setDecision(undefined);
    if (error) resource.reload();
  }

  async function save(action:'save'|'publish'|'cancel',id:string,expectedRevision:number,exam:ExamInput|null=null) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await request(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({workspaceId,id,action,expectedRevision,exam}),
      });
      if (exam&&data) {
        if (campus&&campus!==exam.campusId) setCampus(exam.campusId);
        if (exam.date<data.today||exam.date>data.through) setPeriod('all');
        if (!expectedRevision || campus&&campus!==exam.campusId ||
          (period==='upcoming'&&(exam.date<data.today||exam.date>data.through))) setPage(0);
      }
      if (action==='cancel'&&period==='upcoming'&&page>0&&data?.exams.length===1) setPage(page-1);
      setMessage(action==='publish'?'Exam published.':action==='cancel'?'Exam cancelled.':expectedRevision?'Exam updated.':'Exam draft saved.');
      setEditor(undefined);
      setDecision(undefined);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'The exam could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <AppSection className="exam-datesheets" id="exam-datesheets" title="Exam datesheets"
    description="Schedule papers by class and subject across your assigned campuses."
    actions={data&&data.classes.length>0&&data.subjects.length>0&&<button type="button" className="button primary"
      onClick={event=>openEditor(event.currentTarget)}><Plus size={16} aria-hidden="true"/> Schedule exam</button>}>
    <AppToast message={message||undefined}/>
    {resource.error&&<AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.loading&&<AppLoading label="Loading datesheet…"/>}
    <div className="app-toolbar exam-datesheet-filters">
      <nav className="dept-segmented" aria-label="Datesheet period">
        <button type="button" className="button" aria-pressed={period==='upcoming'}
          onClick={()=>{setPeriod('upcoming');setPage(0)}}>Next 14 days</button>
        <button type="button" className="button" aria-pressed={period==='all'}
          onClick={()=>{setPeriod('all');setPage(0)}}>All exams</button>
      </nav>
      <Field label="Filter by campus"><select value={campus} onChange={event=>{setCampus(event.target.value);setPage(0)}}>
        <option value="">All assigned campuses</option>
        {data?.campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        {!data&&campus&&<option value={campus}>Selected campus</option>}
      </select></Field>
    </div>
    {data&&(data.campuses.length===0?<p>Ask School Admin to assign you to a campus to manage its datesheets.</p>:<>
        {(!data.classes.length||!data.subjects.length)&&
          <p>Set up classes at your assigned campuses and add school subjects before scheduling exams.</p>}
        <p className="exam-datesheet-range">{period==='upcoming'&&<>
          <time dateTime={data.today}>{dateLabel(data.today,longDate)}</time> to <time dateTime={data.through}>{dateLabel(data.through,longDate)}</time>{' · '}
        </>}Times shown in {timeZoneName(data.timezone)}.</p>
        {data.exams.length?<ul className="exam-datesheet-list">{data.exams.map(exam=><li key={exam.id}>
          <div className="exam-datesheet-slot">
            <time dateTime={exam.date}>{dateLabel(exam.date,longDate)}</time>
            <span>{exam.startsAt}–{exam.endsAt}</span>
          </div>
          <div className="exam-datesheet-exam">
            <div><h3>{exam.title}</h3><Badge tone="neutral">{examStatuses[exam.status]}</Badge></div>
            <p>{exam.subject} · {exam.className} · {exam.campusName}{exam.room&&<> · {exam.room}</>}</p>
          </div>
          {exam.status!=='cancelled'&&<div className="exam-datesheet-actions">
            {exam.status==='draft'&&<button type="button" className="button primary" aria-haspopup="dialog"
              aria-label={'Publish '+exam.title} onClick={event=>{begin(event.currentTarget);setDecision({action:'publish',exam})}}>Publish</button>}
            <button type="button" className="button" aria-haspopup="dialog" aria-label={'Edit '+exam.title}
              onClick={event=>openEditor(event.currentTarget,exam)}>Edit</button>
            <button type="button" className="button" aria-haspopup="dialog" aria-label={'Cancel '+exam.title}
              onClick={event=>{begin(event.currentTarget);setDecision({action:'cancel',exam})}}>Cancel</button>
          </div>}
        </li>)}</ul>:<p className="exam-datesheet-empty">{period==='upcoming'?'No exams in the next 14 days. Use Schedule exam to add a paper, or switch to All exams.':'No exams scheduled yet. Use Schedule exam to add the first paper.'}</p>}
      </>)}
    {(page>0||data?.hasMore)&&<nav className="exam-datesheet-actions" aria-label="Datesheet pages">
      <button className="button" type="button" disabled={resource.loading||page===0} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={resource.loading||!data?.hasMore||page>=10000}
        onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
    {editor&&data&&<Modal title={editor.revision?'Edit exam':'Schedule exam'} eyebrow="" className="exam-datesheet-dialog"
      returnFocus={trigger} closeOnBackdrop={!busy} onClose={close}>
      <ExamForm data={data} editor={editor} busy={busy} error={error} onClose={close}
        onInvalid={()=>setError('Complete the exam details and choose an end time after the start.')}
        onSave={exam=>void save('save',editor.id,editor.revision,exam)}/>
    </Modal>}
    {decision&&<Modal title={decisionTitle} eyebrow="" className="exam-datesheet-dialog" closeOnBackdrop={!busy}
      returnFocus={trigger} onClose={close}>
      <div className="modal-body">
        <h3>{decision.exam.title}</h3>
        <p>{decision.exam.subject} · {decision.exam.className} · {decision.exam.campusName}</p>
        <p>{dateLabel(decision.exam.date,longDate)} · {decision.exam.startsAt}–{decision.exam.endsAt}</p>
        <p>{decision.action==='publish'?'The exam will appear on calendars for assigned teachers, students and linked parents.':
          decision.exam.status==='published'?'This exam will be removed from the shared calendar.':'This draft will be marked cancelled.'}</p>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button>
          <button className={'button '+(decision.action==='publish'?'primary':'danger')} type="button" disabled={busy}
            onClick={()=>void save(decision.action,decision.exam.id,decision.exam.revision)}>
            {busy?'Saving…':decision.action==='publish'?'Publish to calendar':'Confirm cancellation'}
          </button>
        </div>
      </div>
    </Modal>}
  </AppSection>;
}

function ExamForm({data,editor,busy,error,onClose,onSave,onInvalid}:{
  data:Datesheet;editor:Editor;busy:boolean;error:string;onClose:()=>void;onSave:(exam:ExamInput)=>void;onInvalid:()=>void;
}) {
  const [campus,setCampus]=useState(editor.initial.campusId);
  const [classId,setClassId]=useState(editor.initial.classId);
  const classes=data.classes.filter(cls=>cls.campusId===campus);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const exam=parseExam(Object.fromEntries(fields));
    if (!exam) {onInvalid();return}
    onSave(exam);
  }
  return <form className="modal-body exam-datesheet-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      <Field label="Exam name"><input name="title" autoFocus required minLength={3} maxLength={120} defaultValue={editor.initial.title}/></Field>
      <div className="exam-datesheet-fields">
        <Field label="Campus"><select name="campusId" value={campus} required onChange={event=>{
          setCampus(event.target.value);setClassId('');
        }}>
          <option value="" disabled>Select campus</option>
          {data.campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select></Field>
        <Field label="Class"><select name="classId" required value={classId} onChange={event=>setClassId(event.target.value)}>
          <option value="" disabled>Select class</option>
          {classes.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select></Field>
      </div>
      <Field label="Subject"><select name="subject" required defaultValue={data.subjects.includes(editor.initial.subject)?editor.initial.subject:''}>
        <option value="" disabled>Select subject</option>
        {data.subjects.map(subject=><option key={subject}>{subject}</option>)}
      </select></Field>
      <Field label="Exam date"><input name="date" type="date" required min={firstCalendarMonth+'-01'}
        max={lastCalendarMonth+'-31'} defaultValue={editor.initial.date}/></Field>
      <div className="exam-datesheet-fields">
        <Field label="Start time"><input name="startsAt" type="time" required defaultValue={editor.initial.startsAt}/></Field>
        <Field label="End time"><input name="endsAt" type="time" required defaultValue={editor.initial.endsAt}/></Field>
      </div>
      <Field label="Room"><input name="room" maxLength={120} defaultValue={editor.initial.room}/></Field>
    </fieldset>
    {editor.published&&<p>Saving changes updates the published datesheet and calendars.</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="form-actions">
      <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="button primary" type="submit" disabled={busy}>
        {busy?'Saving…':editor.published?'Save changes':'Save draft'}
      </button>
    </div>
  </form>;
}
