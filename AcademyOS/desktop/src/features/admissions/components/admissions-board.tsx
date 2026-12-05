'use client';

import {useState,type FormEvent} from 'react';
import {
  admissionActivityFilters,admissionAppointmentKinds,admissionAppointmentOutcomes,admissionDocumentKeys,admissionDocumentLabels,
  admissionDocumentStatusLabels,admissionLabels,admissionOfferReady,admissionResponseChannels,admissionResponseTime,admissionStages,
  type Admission,type AdmissionAppointmentKind,type AdmissionAppointmentQueue,type AdmissionBoard,
  type AdmissionResponseMetrics,type AdmissionSeatCategory,type AdmissionSection,type AdmissionSummary,
} from '@/features/admissions/lib/admissions';
import {admissionOfferNumber,admissionOffersPath,type AdmissionOfferRegister as OfferRegister} from '@/features/admissions/lib/admission-offers';
import {dateLabel} from '@/shared/lib/dates';
import {Field,Modal} from '@/shared/ui/primitives';
import {
  AdmissionAppointmentForm,AdmissionsAppointments,AppointmentTime,type AppointmentEdit,type AppointmentPeriod,
} from './admissions-appointments';
import {AdmissionOfferForm,AdmissionOfferRegister,OfferPdfLink,type OfferEdit} from './admission-offers';
import {AdmissionsFamilyOnboarding} from './admissions-family-onboarding';
import {AdmissionsStudentIdCard} from './admissions-student-id-card';
import {AdmissionsSiblingPriority} from './admissions-sibling-priority';
import {SiblingPriorityBadge} from './sibling-priority-badge';
import {AdmissionsSeatMatrix} from './admissions-seat-matrix';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './admissions-board.css';
import {AppError,AppLoading,AppSection,AppToast,SummaryStrip} from '@/shared/ui/workspace-data';

const path = '/api/staff/admissions';
const advance = {
  enquiry:'Mark applied',applied:'',interaction:'',offered:'Verify fee receipt',fee_verified:'Enroll student',
  admitted:'',withdrawn:'',
};
type ApplicationEdit = {action:'create';id:string} | {action:'advance'|'documents'|'first_response'|'follow_up'|'withdraw';record:Admission};
type Edit = ApplicationEdit | AppointmentEdit | OfferEdit;

function isOfferEdit(edit:Edit): edit is OfferEdit {
  return edit.action==='issue_offer' || edit.action==='request_offer_exception';
}

function isAppointmentEdit(edit:Edit): edit is AppointmentEdit {
  return edit.action==='schedule_appointment' || edit.action==='record_appointment_outcome';
}

function missingDocuments(record:Admission) {
  return admissionDocumentKeys.filter(document=>!record.document_checklist[document]);
}

export function AdmissionsOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{summary:AdmissionSummary;classes:AdmissionSection[];responseMetrics:AdmissionResponseMetrics}>(path+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <AppSection id="director-admissions" className="admissions-panel" title="Applications by stage">
    {resource.loading && <AppLoading label="Loading admissions totals…"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.data && <>
      <AdmissionsCounts summary={resource.data.summary} responseMetrics={resource.data.responseMetrics}/>
      <AdmissionsSeatMatrix sections={resource.data.classes}/>
    </>}
  </AppSection>;
}

function AdmissionsCounts({summary,responseMetrics,stage,onStage}:{
  summary:AdmissionSummary;responseMetrics:AdmissionResponseMetrics;stage?:string;onStage?:(stage:string)=>void;
}) {
  const counts = new Map(summary.map(item=>[item.stage,item.total]));
  const {newToday,overdueEnquiries,averageResponseSeconds} = responseMetrics;
  return <>
    <ol className="admissions-pipeline" aria-label="Applications by stage">
      {admissionStages.map(value=><li key={value}>{onStage
        ? <button type="button" aria-pressed={stage===value} onClick={()=>onStage(stage===value?'':value)}>
            <span>{admissionLabels[value]}</span><strong>{counts.get(value) ?? 0}</strong>
          </button>
        : <div><span>{admissionLabels[value]}</span><strong>{counts.get(value) ?? 0}</strong></div>}</li>)}
    </ol>
    <SummaryStrip label="Enquiry activity" entries={[
      {label:'New enquiries today',value:newToday,note:'Opened since midnight'},
      {label:'Follow-ups due',value:summary.reduce((total,item)=>total+item.due,0),note:'Due today or earlier'},
      {label:'Unanswered for 24 hours',value:overdueEnquiries,tone:overdueEnquiries?'warning':'neutral',note:overdueEnquiries?'Enquiries still waiting for a first reply':'None waiting over a day'},
      {label:'Average first response today',value:averageResponseSeconds===null?'None yet':admissionResponseTime(averageResponseSeconds),
        note:averageResponseSeconds===null?'No first responses logged today':'From enquiry to first reply'},
    ]}/>
  </>;
}

export function AdmissionsBoard({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const [stage,setStage] = useState('');
  const [page,setPage] = useState(0);
  const [appointmentPeriod,setAppointmentPeriod] = useState<AppointmentPeriod>('upcoming');
  const [appointmentPage,setAppointmentPage] = useState(0);
  const [registerOpen,setRegisterOpen] = useState(false);
  const [registerPage,setRegisterPage] = useState(0);
  const [edit,setEdit] = useState<Edit>();
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const params = new URLSearchParams({workspaceId,page:String(page)});
  if (stage) params.set('stage',stage);
  const resource = useAcademicResource<AdmissionBoard>(path+'?'+params,true);
  const queue = useAcademicResource<AdmissionAppointmentQueue>(path+'?'+new URLSearchParams({
    workspaceId,view:'appointments',period:appointmentPeriod,page:String(appointmentPage),
  }));
  const register = useAcademicResource<OfferRegister>(registerOpen
    ? admissionOffersPath+'?'+new URLSearchParams({workspaceId,page:String(registerPage)})
    : undefined);
  const data = resource.data;

  function choose(next?: Edit) {
    setEdit(next);
    setError('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const creating = edit.action==='create';
    const appointmentAction = isAppointmentEdit(edit);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (appointmentAction && edit.appointment) values.appointmentId=edit.appointment.id;
    try {
      const offerAction = isOfferEdit(edit);
      const action = edit.action==='issue_offer'?'issue':edit.action==='request_offer_exception'?'request_exception':edit.action;
      await request(offerAction?admissionOffersPath:path,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
          workspaceId,action,id:creating?edit.id:edit.record.id,revision:creating?0:edit.record.revision,values,
        }),
      });
      setEdit(undefined);
      if (creating) {setPage(0);setStage('');}
      else if (page && data?.records.length===1 && stage && stage!=='new_today') {
        const leavesFilter = edit.action==='withdraw' ||
          appointmentAction && stage==='applied' && edit.record.stage==='applied' ||
          edit.action==='issue_offer' && stage==='interaction' ||
          edit.action==='advance' && (stage!=='follow_ups_due' || edit.record.stage==='fee_verified') ||
          edit.action==='first_response' && stage==='overdue_enquiries' ||
          edit.action==='follow_up' && stage==='follow_ups_due' &&
            (!values.followUpOn || String(values.followUpOn)>data.today);
        if (leavesFilter) setPage(page-1);
      }
      if (appointmentAction) setAppointmentPage(0);
      if (edit.action==='issue_offer') {setRegisterPage(0);register.reload()}
      setMessage(creating?'Enquiry added.':edit.action==='withdraw'?'Application withdrawn.'
        :edit.action==='schedule_appointment'?edit.appointment?'Appointment rescheduled.':'Appointment scheduled.'
        :edit.action==='record_appointment_outcome'?'Outcome recorded.'
        :edit.action==='issue_offer'?'Offer letter issued.'
        :edit.action==='request_offer_exception'?'Offer exception sent for review.'
        :edit.action==='documents'?'Document checklist saved.':edit.action==='follow_up'?'Follow-up updated.'
        :edit.action==='first_response'?'First response logged.'
        :edit.record.stage==='fee_verified'?'Student enrolled in the selected section.':'Application updated.');
      resource.reload();
      queue.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'This application could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const formProps = {
    busy,error,save,close:()=>{if (!busy) choose()},
    reload:()=>{choose();resource.reload();queue.reload()},
  };

  return <AppSection id="staff-admissions" className="admissions-panel" title="Enquiry pipeline"
    description="Enquiries, interviews, offers and seats, from first contact to admission."
    actions={data && <button className="button primary" type="button" disabled={!data.grades.length}
      onClick={()=>choose({action:'create',id:crypto.randomUUID()})}>New enquiry</button>}>
    <AppToast message={message||undefined}/>
    {resource.loading && <AppLoading label="Loading admissions…"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {data && <>
      <AdmissionsCounts summary={data.summary} responseMetrics={data.responseMetrics}
        stage={stage} onStage={value=>{setStage(value);setPage(0)}}/>
      {!data.grades.length && <p>Configure grades in the academic year before adding enquiries.</p>}
      <div className="admissions-desk">
      <div className="admissions-applications">
      <div className="app-toolbar"><Field label="Filter applications"><select value={stage} onChange={event=>{setStage(event.target.value);setPage(0)}}>
        <option value="">All stages</option>
        <optgroup label="Enquiry activity">
          {Object.entries(admissionActivityFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </optgroup>
        <optgroup label="Application stage">
          {admissionStages.map(value=><option key={value} value={value}>{admissionLabels[value]}</option>)}
        </optgroup>
      </select></Field></div>
      {data.records.length ? <ul className="admissions-list">{data.records.map(record=><AdmissionRow key={record.id} record={record}
        workspaceId={workspaceId} today={data.today} responseCutoff={data.responseCutoff} choose={choose} refresh={resource.reload}/>)}</ul>
        : <p>{stage ? 'No applications match this filter.' : 'Add the first enquiry to start tracking admissions.'}</p>}
      {(page>0 || data.hasMore) && <div className="admissions-actions">
        <button type="button" className="button" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={!data.hasMore} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
      </div>
      <AdmissionsAppointments queue={queue} timezone={data.timezone} period={appointmentPeriod} page={appointmentPage}
        onPeriod={period=>{setAppointmentPeriod(period);setAppointmentPage(0)}} onPage={setAppointmentPage} choose={choose}/>
      </div>
      <AdmissionsSeatMatrix sections={data.classes}/>
      <AdmissionOfferRegister workspaceId={workspaceId} open={registerOpen} onOpen={setRegisterOpen}
        register={register} page={registerPage} onPage={setRegisterPage}/>
    </>}
    {edit && data && (isOfferEdit(edit)
      ? <AdmissionOfferForm edit={edit} campuses={data.campuses} {...formProps}/>
      : isAppointmentEdit(edit)
      ? <AdmissionAppointmentForm edit={edit} timezone={data.timezone} {...formProps}/>
      : <AdmissionForm edit={edit} data={data} {...formProps}/>)}
  </AppSection>;
}

function AdmissionRow({record,workspaceId,today,responseCutoff,choose,refresh}:{
  record:Admission;workspaceId:string;today:string;responseCutoff:string;choose:(edit:Edit)=>void;refresh:()=>void;
}) {
  const [expanded,setExpanded] = useState(false);
  const createdAt = Date.parse(record.created_at);
  const responseTime = record.first_response_at
    ? admissionResponseTime((Date.parse(record.first_response_at)-createdAt)/1000)
    : null;
  const overdue = record.stage==='enquiry' && !responseTime && createdAt<=Date.parse(responseCutoff);
  const missing = missingDocuments(record).length;
  const open = record.stage!=='admitted' && record.stage!=='withdrawn';
  const offer = record.offer;
  const appointmentsLocked = offer?.status==='pending' || offer?.status==='approved';
  const canManageAppointments = (record.stage==='applied' || record.stage==='interaction') && !appointmentsLocked;
  const appointments = record.appointments ?? [];
  const availableKinds = (Object.keys(admissionAppointmentKinds) as AdmissionAppointmentKind[])
    .filter(kind=>!appointments.some(item=>item.kind===kind && item.outcome!=='no_show'));
  const canOffer = admissionOfferReady(appointments);
  const needsReview = Boolean(offer) || appointments.some(item=>item.outcome==='not_recommended');
  return <li>
    <details onToggle={event=>setExpanded(event.currentTarget.open)}>
      <summary><strong>{record.student_name}</strong> <span>{record.grade} · {admissionLabels[record.stage]}</span>
        <SiblingPriorityBadge status={record.siblingPriority}/>
        {overdue && <small className="admissions-response-flag">Unanswered for 24 hours</small>}
        {responseTime && record.first_response_channel && <small>
          First response in {responseTime} · {admissionResponseChannels[record.first_response_channel]}
        </small>}
        {record.follow_up_on && <small>{record.follow_up_on<=today?'Follow-up due':'Follow up'} · {dateLabel(record.follow_up_on)}</small>}
        {open && record.stage!=='enquiry' && <small className={missing?'admissions-document-flag':undefined}>
          {missing ? missing+(missing===1?' document missing':' documents missing') : 'All checklist documents received'}
        </small>}
      </summary>
      <p>{record.guardian_name} · {record.guardian_email}</p>
      {record.source && <p>Source · {record.source}</p>}
      {record.receipt_reference && <p>Receipt reference · {record.receipt_reference}</p>}
      {record.admission_number && <p>Admission number · {record.admission_number}</p>}
      {(canManageAppointments || appointments.length>0) && <section aria-label="Application appointments">
        <h3 className="admissions-checklist-heading">Appointments</h3>
        {appointments.length>0 && <ul className="admissions-appointment-list">
          {[...appointments].sort((a,b)=>a.starts_at.localeCompare(b.starts_at)).map(appointment=><li key={appointment.id}>
            <div>
              <strong>{admissionAppointmentKinds[appointment.kind]}</strong>
              <span><AppointmentTime startsAt={appointment.starts_at}/>{appointment.location && <> · {appointment.location}</>}</span>
              <span>{appointment.outcome?admissionAppointmentOutcomes[appointment.outcome]:'Scheduled'}</span>
              {appointment.notes && <p>{appointment.notes}</p>}
            </div>
            {canManageAppointments && !appointment.outcome && <div className="admissions-actions">
              <button type="button" className="button" onClick={()=>choose({action:'schedule_appointment',record,appointment})}>Reschedule</button>
              <button type="button" className="button" onClick={()=>choose({action:'record_appointment_outcome',record,appointment})}>Record outcome</button>
            </div>}
          </li>)}
        </ul>}
        {canManageAppointments && availableKinds.length>0 && <div className="admissions-actions">
          <button type="button" className="button" onClick={()=>choose({action:'schedule_appointment',record,kinds:availableKinds})}>Schedule interview or test</button>
          <button type="button" className="text-button"
            onClick={()=>choose({action:'record_appointment_outcome',record,kinds:availableKinds})}>Record past appointment</button>
        </div>}
        {record.stage==='interaction' && !canOffer && <p>Complete at least one interview or test and record all scheduled outcomes before making an offer.</p>}
      </section>}
      {(record.stage==='interaction' || offer?.status==='issued') && <section aria-label="Admission offer">
        <h3 className="admissions-checklist-heading">Admission offer</h3>
        {offer?.status==='issued' && offer.serial && <div className="admissions-actions">
          <strong>{admissionOfferNumber(offer.serial)}</strong>
          <OfferPdfLink workspaceId={workspaceId} admission={record.id} serial={offer.serial}/>
        </div>}
        {record.stage==='interaction' && offer?.status==='pending' && <div className="admissions-actions">
          <p>Awaiting Principal or Director approval.</p>
          <button type="button" className="text-button" onClick={refresh}>Check for a decision</button>
        </div>}
        {record.stage==='interaction' && canOffer && !offer && needsReview &&
          <p>A not-recommended assessment needs approval before an offer can be issued.</p>}
        {record.stage==='interaction' && offer?.status==='declined' && <p>Exception declined{offer.decision_note?'. '+offer.decision_note:'.'}</p>}
        {record.stage==='interaction' && canOffer && offer?.status!=='pending' && <div className="admissions-actions">
          {(!needsReview || offer?.status==='approved') && <button type="button" className="button primary"
            onClick={()=>choose({action:'issue_offer',record})}>{offer?.status==='approved'?'Issue approved offer letter':'Issue offer letter'}</button>}
          {offer?.status!=='approved' && <button type="button" className="button"
            onClick={()=>choose({action:'request_offer_exception',record})}>
            {offer?.status==='declined'?'Request review again':'Request exception approval'}
          </button>}
        </div>}
      </section>}
      {expanded && (open || record.siblingPriority) && <AdmissionsSiblingPriority workspaceId={workspaceId}
        admissionId={record.id} applicant={record.student_name} refresh={refresh}/>}
      {record.stage==='admitted' && <AdmissionsFamilyOnboarding workspaceId={workspaceId} admissionId={record.id}/>}
      {record.stage==='admitted' && expanded && <AdmissionsStudentIdCard workspaceId={workspaceId} admissionId={record.id}/>}
      <h3 className="admissions-checklist-heading">Document checklist</h3>
      <dl className="admissions-checklist">
        {admissionDocumentKeys.map(document=>{
          const status = record.document_checklist[document] ?? 'missing';
          return <div key={document}><dt>{admissionDocumentLabels[document]}</dt>
            <dd className={status==='missing'?'admissions-document-flag':undefined}>{admissionDocumentStatusLabels[status]}</dd></div>;
        })}
      </dl>
      {open && <div className="admissions-actions">
        {advance[record.stage] && <button type="button" className="button primary"
          onClick={()=>choose({action:'advance',record})}>{advance[record.stage]}</button>}
        {!record.first_response_at && <button type="button" className="button"
          onClick={()=>choose({action:'first_response',record})}>Log first response</button>}
        <button type="button" className="button" onClick={()=>choose({action:'documents',record})}>Update checklist</button>
        <button type="button" className="button" onClick={()=>choose({action:'follow_up',record})}>Schedule follow-up</button>
        <button type="button" className="text-button" onClick={()=>choose({action:'withdraw',record})}>Withdraw</button>
      </div>}
    </details>
  </li>;
}

function AdmissionForm({edit,data,busy,error,save,close,reload}:{
  edit:ApplicationEdit; data:AdmissionBoard; busy:boolean; error:string;
  save:(event:FormEvent<HTMLFormElement>)=>void;close:()=>void;reload:()=>void;
}) {
  const [seatCategory,setSeatCategory] = useState<AdmissionSeatCategory>('general');
  const record = edit.action==='create' ? undefined : edit.record;
  const enrolling = edit.action==='advance' && record?.stage==='fee_verified';
  const classes = enrolling ? data.classes.filter(cls=>cls.grade===record?.grade) : [];
  const hasRteSeats = classes.some(cls=>cls.rteReserved>0);
  const seatsField = seatCategory==='rte' ? 'rteAvailable' : 'generalAvailable';
  const hasAvailableSection = classes.some(cls=>cls[seatsField]>0);
  const missing = enrolling && record ? missingDocuments(record) : [];
  const title = edit.action==='create' ? 'New enquiry' : edit.action==='advance' ? advance[edit.record.stage]
    : edit.action==='documents' ? 'Update document checklist'
    : edit.action==='first_response' ? 'Log first response'
    : edit.action==='withdraw' ? 'Withdraw application?' : 'Schedule follow-up';
  return <Modal title={title} eyebrow="" onClose={close} closeOnBackdrop={!busy}>
    <form className="modal-body admissions-form" onSubmit={save}>
      {record && <p><strong>{record.student_name}</strong> · {record.grade}</p>}
      <fieldset disabled={busy}>
        {edit.action==='create' && <>
          <Field label="Student name"><input name="studentName" minLength={2} maxLength={120} required/></Field>
          <Field label="Parent or guardian name"><input name="guardianName" minLength={2} maxLength={120} required/></Field>
          <Field label="Contact email"><input name="email" type="email" maxLength={254} required/></Field>
          <Field label="Grade sought"><select name="grade" required defaultValue="">
            <option value="">Choose a grade</option>{data.grades.map(grade=><option key={grade}>{grade}</option>)}
          </select></Field>
          <Field label="Enquiry source"><input name="source" maxLength={80}/></Field>
        </>}
        {(edit.action==='create' || edit.action==='follow_up') &&
          <Field label="Next follow-up" hint="Leave blank to clear the follow-up date."><input name="followUpOn" type="date" defaultValue={record?.follow_up_on ?? ''}/></Field>}
        {edit.action==='advance' && record?.stage==='offered' &&
          <Field label="Finance receipt reference" hint="Use the reference from a payment Finance has already verified."><input name="receiptReference" minLength={3} maxLength={100} required/></Field>}
        {edit.action==='first_response' &&
          <Field label="Contact method" hint="Saving records the current time as the first response.">
            <select name="channel" defaultValue="" required>
              <option value="">Choose a method</option>
              {Object.entries(admissionResponseChannels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select>
          </Field>}
        {edit.action==='documents' && admissionDocumentKeys.map(document=>
          <Field key={document} label={admissionDocumentLabels[document]}>
            <select name={document} defaultValue={edit.record.document_checklist[document] ?? 'missing'}>
              {Object.entries(admissionDocumentStatusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select>
          </Field>)}
        {missing.length>0 && <div className="admissions-document-warning">
          <strong>Missing admission documents</strong>
          <ul>{missing.map(document=><li key={document}>{admissionDocumentLabels[document]}</li>)}</ul>
        </div>}
        {enrolling && (classes.length ? <>
          {hasRteSeats && <Field label="Seat type"><select name="seatCategory" value={seatCategory}
            onChange={event=>setSeatCategory(event.target.value==='rte'?'rte':'general')}>
            <option value="general">General</option>
            <option value="rte">Reserved RTE</option>
          </select></Field>}
          {!hasAvailableSection && <p className="admissions-document-flag">
            {seatCategory==='rte'?'No reserved RTE seats are available for this grade.':'No general seats are available for this grade.'}
          </p>}
          <Field label="Class and section"><select key={seatCategory} name="classId" defaultValue="" required>
            <option value="">Choose a section</option>
            {classes.map(cls=><option key={cls.id} value={cls.id} disabled={cls[seatsField]===0}>
              {cls.name} · {cls.campus} · {cls.full?'Full':cls.capacity===null&&seatCategory==='general'
                ?'Capacity not set':cls[seatsField]+' available'}
            </option>)}
          </select></Field>
          <Field label="Admission number"><input name="admissionNumber" maxLength={64} required/></Field>
          <p>Enrollment adds the student directly to this section’s roster.</p>
        </> : <p>Ask School Admin to create a section for {record?.grade} before enrolling this student.</p>)}
        {edit.action==='withdraw' && <p>The application remains in the admissions history and stops appearing in follow-ups.</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error} <button className="text-button" type="button" onClick={reload}>Reload applications</button></p>}
      <div className="form-actions">
        <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy || enrolling && !hasAvailableSection}>
          {busy?'Saving…':edit.action==='create'?'Save enquiry':edit.action==='documents'?'Save checklist'
            :edit.action==='withdraw'?'Withdraw application':title}
        </button>
      </div>
    </form>
  </Modal>;
}
