'use client';

import {useState,type FormEvent} from 'react';
import {
  certificateKinds,certificateStages,type CertificateAction,type CertificateQueue,
  type CertificateRecord,type CertificateStaffView,
} from '@/lib/certificates';
import {dateLabel} from '@/lib/teacher/model';
import {Badge,Field,Modal} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './certificate-requests.css';

const staffEndpoint = '/api/staff/certificates';
const guardianEndpoint = '/api/family/certificates';
const queueTitles = {office:'Certificate register',finance:'Finance clearance',library:'Library clearance',
  principal:'Certificate approvals',guardian:'Certificate requests'};
const actions = {
  request:{label:'Request certificate',success:'Certificate request saved.'},
  clear_finance:{label:'Confirm fee clearance',success:'Finance clearance recorded.'},
  clear_library:{label:'Confirm library clearance',success:'Library clearance recorded.'},
  approve:{label:'Approve request',success:'Certificate approved.'},
  decline:{label:'Decline request',success:'Certificate declined.'},
  issue:{label:'Issue certificate',success:'Certificate issued.'},
  cancel:{label:'Cancel request',success:'Certificate request cancelled.'},
};
type QueueView = Exclude<CertificateStaffView,'director'>|'guardian';
type Editor = {id:string;action:CertificateAction;record?:CertificateRecord};

export function CertificateOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{pending:number}>(staffEndpoint+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <section className="staff-card certificate-panel" id="director-certificates" aria-labelledby="director-certificates-title">
    <h2 id="director-certificates-title">Certificates</h2>
    {resource.loading && <p role="status">Loading certificate counts…</p>}
    {resource.error && <p role="alert">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data && <p><strong>{resource.data.pending}</strong> pending {resource.data.pending===1?'request':'requests'}</p>}
  </section>;
}

export function StaffCertificates({workspaceId,view}:{workspaceId:string;view:Exclude<QueueView,'guardian'>}) {
  return <CertificateRequests endpoint={staffEndpoint} filters={{workspaceId,view}} view={view}/>;
}

export function GuardianCertificates({link}:{link:string}) {
  return <CertificateRequests endpoint={guardianEndpoint} filters={{link}} view="guardian"/>;
}

function CertificateRequests({endpoint,filters,view}:{endpoint:string;filters:Record<string,string>;view:QueueView}) {
  const [page,setPage] = useState(0);
  const [editor,setEditor] = useState<Editor>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const query = endpoint+'?'+new URLSearchParams(filters);
  const resource = useAcademicResource<CertificateQueue>(query+'&page='+page,true);
  const data = resource.data;
  const id = view==='guardian'?'family-certificates':'staff-certificates';
  const canRequest = view==='office'||view==='guardian';

  function open(action:CertificateAction,record?:CertificateRecord) {
    setError('');
    setEditor({id:record?.id ?? crypto.randomUUID(),action,record});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...Object.fromEntries(new FormData(event.currentTarget)),...filters,
        id:editor.id,revision:editor.record?.revision ?? 0,action:editor.action,
      })});
      setMessage(actions[editor.action].success);
      if (editor.action==='request') setPage(0);
      setEditor(undefined);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The certificate could not be updated.');
    } finally {setBusy(false)}
  }

  return <section className={(view==='guardian'?'family-panel':'staff-card')+' certificate-panel'} id={id} aria-labelledby={id+'-title'}>
    <div className="certificate-heading">
      <h2 id={id+'-title'}>{queueTitles[view]}</h2>
      {canRequest && data && <button className="button primary" type="button" disabled={view==='office'&&!data.students?.length}
        onClick={()=>open('request')}>Request certificate</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {resource.loading && !data && <p role="status">Loading certificate requests…</p>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {data && <>
      {data.records.length ? <ul className="certificate-list">{data.records.map(record=><li key={record.id}>
        <div className="certificate-heading">
          <div>
            <h3>{certificateKinds[record.kind]}</h3>
            {record.student && <p>{[record.student,record.admissionNo,record.campus].filter(Boolean).join(' · ')}</p>}
            <small>Requested {dateLabel(record.requestedOn)}{record.issuedOn?' · Issued '+dateLabel(record.issuedOn):''}</small>
          </div>
          <Badge tone="neutral">{certificateStages[record.stage]}</Badge>
        </div>
        {record.stage==='clearance' && <p className="certificate-clearance">
          {record.finance?'Finance cleared':'Finance pending'} · {record.library?'Library cleared':'Library pending'}
        </p>}
        {record.note && <p className="certificate-note">{record.note}</p>}
        {record.approver && <p>{record.stage==='declined'?'Reviewed by':'Approved by'} {record.approver}</p>}
        {record.decisionNote && <p className="certificate-note">{record.decisionNote}</p>}
        <div className="certificate-actions">
          {view==='finance' && !record.finance && <button className="button" type="button" onClick={()=>open('clear_finance',record)}>Confirm fee clearance</button>}
          {view==='library' && !record.library && <button className="button" type="button" onClick={()=>open('clear_library',record)}>Confirm library clearance</button>}
          {view==='principal' && record.stage==='approval' && <>
            <button className="button primary" type="button" onClick={()=>open('approve',record)}>Approve request</button>
            <button className="button" type="button" onClick={()=>open('decline',record)}>Decline request</button>
          </>}
          {view==='office' && record.stage==='approved' && <button className="button primary" type="button" onClick={()=>open('issue',record)}>Issue certificate</button>}
          {view==='office' && ['clearance','approval','approved'].includes(record.stage) &&
            <button className="text-button" type="button" onClick={()=>open('cancel',record)}>Cancel request</button>}
          {record.serial && <a className="button" href={query+'&print='+encodeURIComponent(record.id)} target="_blank" rel="noreferrer">
            Open {record.serial} for printing
          </a>}
        </div>
      </li>)}</ul> : <p>{data.campusMissing?'Ask School Admin to assign you to a campus.':'No certificate requests in this view.'}</p>}
      {(page>0 || data.hasMore) && <div className="certificate-actions">
        <button className="button" type="button" disabled={page===0||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!data.hasMore||page===10000||resource.loading} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {editor && data && <CertificateEditor editor={editor} data={data} busy={busy} error={error} onSave={save}
      onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function CertificateEditor({editor,data,busy,error,onSave,onClose}:{
  editor:Editor;data:CertificateQueue;busy:boolean;error:string;onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,record} = editor;
  const title = actions[action].label;
  return <Modal title={title} eyebrow="" onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body certificate-form" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {record && <p><strong>{certificateKinds[record.kind]}</strong>{record.student?' · '+record.student:''}</p>}
        {action==='request' && <>
          {data.students && <Field label="Student"><select name="studentId" required defaultValue="">
            <option value="" disabled>Choose a student</option>
            {data.students.map(student=><option key={student.id} value={student.id}>{student.name} · {student.admissionNo}</option>)}
          </select></Field>}
          <Field label="Certificate type"><select name="kind" required defaultValue="">
            <option value="" disabled>Choose a certificate</option>
            {Object.entries(certificateKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Reason for request (optional)"><textarea name="note" rows={3} maxLength={300}/></Field>
        </>}
        {action==='clear_finance' && <p>The ledger will check this student’s outstanding fee balance.</p>}
        {action==='clear_library' && <p>Confirm that the student has returned library items and cleared any library dues.</p>}
        {action==='approve' && <p>Front Office can issue the numbered certificate after approval.</p>}
        {action==='decline' && <Field label="Reason for the family"><textarea name="note" required minLength={5} maxLength={300} rows={3}/></Field>}
        {action==='issue' && <>
          <p>The register will assign a certificate number and save the student details as of today.</p>
          {record?.kind==='transfer' && <Field label="Leaving date"><input name="departureOn" type="date" max={data.today} required/></Field>}
        </>}
        {action==='cancel' && <p>The register will keep this request in its history as cancelled.</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Close</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':title}</button>
      </div>
    </form>
  </Modal>;
}
