'use client';

import {useState,type FormEvent} from 'react';
import {
  admissionActivityFilters,admissionDocumentKeys,admissionDocumentLabels,admissionDocumentStatusLabels,admissionLabels,
  admissionResponseChannels,admissionResponseTime,admissionStages,type Admission,type AdmissionBoard,
  type AdmissionResponseMetrics,type AdmissionSeatCategory,type AdmissionSection,type AdmissionSummary,
} from '@/lib/admissions';
import {dateLabel} from '@/lib/teacher/model';
import {Field,Modal} from './ui';
import {AdmissionsSeatMatrix} from './admissions-seat-matrix';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './admissions-board.css';

const path = '/api/staff/admissions';
const advance = {
  enquiry:'Mark applied',applied:'Record interaction',interaction:'Record offer',offered:'Verify fee receipt',fee_verified:'Enroll student',
  admitted:'',withdrawn:'',
};
type Edit = {action:'create';id:string} | {action:'advance'|'documents'|'first_response'|'follow_up'|'withdraw';record:Admission};

function missingDocuments(record:Admission) {
  return admissionDocumentKeys.filter(document=>!record.document_checklist[document]);
}

export function AdmissionsOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{summary:AdmissionSummary;classes:AdmissionSection[];responseMetrics:AdmissionResponseMetrics}>(path+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <section className="staff-card admissions-panel" id="director-admissions" aria-labelledby="director-admissions-title">
    <h2 id="director-admissions-title">Applications by stage</h2>
    {resource.loading && <p role="status">Loading admissions totals…</p>}
    {resource.error && <p role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data && <>
      <AdmissionsCounts summary={resource.data.summary} responseMetrics={resource.data.responseMetrics}/>
      <AdmissionsSeatMatrix sections={resource.data.classes}/>
    </>}
  </section>;
}

function AdmissionsCounts({summary,responseMetrics}:{summary:AdmissionSummary;responseMetrics:AdmissionResponseMetrics}) {
  const counts = new Map(summary.map(item=>[item.stage,item.total]));
  const {newToday,overdueEnquiries,averageResponseSeconds} = responseMetrics;
  return <>
    <dl className="admissions-counts" aria-label="Enquiry activity">
      <div><dt>New enquiries today</dt><dd>{newToday}</dd></div>
      <div><dt>Follow-ups due</dt><dd>{summary.reduce((total,item)=>total+item.due,0)}</dd></div>
      <div><dt>Unanswered for 24 hours</dt><dd className={overdueEnquiries?'admissions-response-flag':undefined}>{overdueEnquiries}</dd></div>
      <div><dt>Average first response today</dt><dd>{averageResponseSeconds===null?'—':admissionResponseTime(averageResponseSeconds)}</dd></div>
    </dl>
    <dl className="admissions-counts admissions-stage-counts" aria-label="Applications by stage">
      {admissionStages.map(stage=><div key={stage}><dt>{admissionLabels[stage]}</dt><dd>{counts.get(stage) ?? 0}</dd></div>)}
    </dl>
  </>;
}

export function AdmissionsBoard({workspaceId}:{workspaceId:string}) {
  const [stage,setStage] = useState('');
  const [page,setPage] = useState(0);
  const [edit,setEdit] = useState<Edit>();
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const params = new URLSearchParams({workspaceId,page:String(page)});
  if (stage) params.set('stage',stage);
  const resource = useAcademicResource<AdmissionBoard>(path+'?'+params);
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
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await academicRequest(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,action:edit.action,id:creating ? edit.id : edit.record.id,revision:creating ? 0 : edit.record.revision,values,
      })});
      setEdit(undefined);
      if (creating) {setPage(0);setStage('');}
      else if (page && data?.records.length===1 && stage && stage!=='new_today') {
        const leavesFilter = edit.action==='withdraw' ||
          edit.action==='advance' && (stage!=='follow_ups_due' || edit.record.stage==='fee_verified') ||
          edit.action==='first_response' && stage==='overdue_enquiries' ||
          edit.action==='follow_up' && stage==='follow_ups_due' &&
            (!values.followUpOn || String(values.followUpOn)>data.today);
        if (leavesFilter) setPage(page-1);
      }
      setMessage(creating?'Enquiry added.':edit.action==='withdraw'?'Application withdrawn.'
        :edit.action==='documents'?'Document checklist saved.':edit.action==='follow_up'?'Follow-up updated.'
        :edit.action==='first_response'?'First response logged.'
        :edit.record.stage==='fee_verified'?'Student enrolled in the selected section.':'Application updated.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'This application could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="staff-card admissions-panel" id="staff-admissions" aria-labelledby="admissions-title">
    <div className="admissions-heading">
      <h2 id="admissions-title">Admissions</h2>
      {data && <button className="button primary" type="button" disabled={!data.grades.length}
        onClick={()=>choose({action:'create',id:crypto.randomUUID()})}>New enquiry</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {resource.loading && <p role="status">Loading admissions…</p>}
    {resource.error && <p role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {data && <>
      <AdmissionsCounts summary={data.summary} responseMetrics={data.responseMetrics}/>
      <AdmissionsSeatMatrix sections={data.classes}/>
      {!data.grades.length && <p>Configure grades in the academic year before adding enquiries.</p>}
      <Field label="Filter applications"><select value={stage} onChange={event=>{setStage(event.target.value);setPage(0)}}>
        <option value="">All stages</option>
        <optgroup label="Enquiry activity">
          {Object.entries(admissionActivityFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </optgroup>
        <optgroup label="Application stage">
          {admissionStages.map(value=><option key={value} value={value}>{admissionLabels[value]}</option>)}
        </optgroup>
      </select></Field>
      {data.records.length ? <ul className="admissions-list">{data.records.map(record=><AdmissionRow key={record.id} record={record}
        today={data.today} responseCutoff={data.responseCutoff} choose={choose}/>)}</ul>
        : <p>{stage ? 'No applications match this filter.' : 'Add the first enquiry to start tracking admissions.'}</p>}
      {(page>0 || data.hasMore) && <div className="admissions-actions">
        <button type="button" className="button" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={!data.hasMore} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {edit && data && <AdmissionForm edit={edit} data={data} busy={busy} error={error} save={save}
      close={()=>{if (!busy) choose()}} reload={()=>{choose();resource.reload()}}/>}
  </section>;
}

function AdmissionRow({record,today,responseCutoff,choose}:{
  record:Admission;today:string;responseCutoff:string;choose:(edit:Edit)=>void;
}) {
  const createdAt = Date.parse(record.created_at);
  const responseTime = record.first_response_at
    ? admissionResponseTime((Date.parse(record.first_response_at)-createdAt)/1000)
    : null;
  const overdue = record.stage==='enquiry' && !responseTime && createdAt<=Date.parse(responseCutoff);
  const missing = missingDocuments(record).length;
  const open = Boolean(advance[record.stage]);
  return <li>
    <details>
      <summary><strong>{record.student_name}</strong> <span>{record.grade} · {admissionLabels[record.stage]}</span>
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
      <h3 className="admissions-checklist-heading">Document checklist</h3>
      <dl className="admissions-checklist">
        {admissionDocumentKeys.map(document=>{
          const status = record.document_checklist[document] ?? 'missing';
          return <div key={document}><dt>{admissionDocumentLabels[document]}</dt>
            <dd className={status==='missing'?'admissions-document-flag':undefined}>{admissionDocumentStatusLabels[status]}</dd></div>;
        })}
      </dl>
      {open && <div className="admissions-actions">
        <button type="button" className="button primary" onClick={()=>choose({action:'advance',record})}>{advance[record.stage]}</button>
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
  edit:Edit; data:AdmissionBoard; busy:boolean; error:string;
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
