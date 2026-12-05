'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {studentIdCardChanged} from '@/features/admissions/lib/admissions-id-card';
import {
  certificateKinds,certificateStages,staffCertificatesPath,type CertificateAction,type CertificateQueue,
  type CertificateRecord,type CertificateStaffView,type StudentIdCard,
} from '@/features/front-office/lib/certificates';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './certificate-requests.css';
import {AppLoading,AppError} from '@/shared/ui/workspace-data';

const guardianEndpoint = '/api/family/certificates';
const queueTitles = {office:'Certificate register',finance:'Finance clearance',library:'Library clearance',
  principal:'Campus certificates',guardian:'Certificate requests'};
const queueIntros = {office:'Transfer, bonafide and character certificates and ID cards, from request to issue.',
  finance:'Confirm fees are clear before a certificate can be issued.',library:'Confirm books are returned before a certificate can be issued.',
  principal:'Approve certificates for your campuses once clearances are done.',guardian:'Track the certificates you have asked the school for.'};
const actions = {
  request:{label:'Request certificate',success:'Certificate request saved.'},
  clear_finance:{label:'Confirm fee clearance',success:'Finance clearance recorded.'},
  clear_library:{label:'Confirm library clearance',success:'Library clearance recorded.'},
  issue:{label:'Issue certificate',success:'Certificate issued.'},
  cancel:{label:'Cancel request',success:'Certificate request cancelled.'},
};
type QueueView = Exclude<CertificateStaffView,'director'>|'guardian';
type EditAction = Exclude<CertificateAction,'approve'|'decline'>;
type Editor = {id:string;action:EditAction;record?:CertificateRecord};

export function CertificateOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{pending:number}>(staffCertificatesPath+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <section className="staff-card certificate-panel" id="director-certificates" aria-labelledby="director-certificates-title">
    <h2 id="director-certificates-title">Requests awaiting review</h2>
    {resource.loading && <AppLoading label="Loading certificate counts…"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.data && (resource.data.pending
      ? <p><strong>{resource.data.pending}</strong> pending {resource.data.pending===1?'request':'requests'} · <a href="/director/approvals-inbox">Open approvals inbox</a></p>
      : <p>No certificate requests are waiting for review.</p>)}
  </section>;
}

export function StaffCertificates({workspaceId,view}:{workspaceId:string;view:Exclude<QueueView,'guardian'>}) {
  return <CertificateRequests endpoint={staffCertificatesPath} filters={{workspaceId,view}} view={view}/>;
}

export function GuardianCertificates({link}:{link:string}) {
  return <CertificateRequests endpoint={guardianEndpoint} filters={{link}} view="guardian"/>;
}

export function StudentDocuments({link}:{link:string}) {
  const url = '/api/family/student-id-card?'+new URLSearchParams({link});
  const {data,error,loading,reload} = useAcademicResource<{card:StudentIdCard|null}>(url);
  return <section className="family-panel certificate-panel" id="family-documents" aria-labelledby="family-documents-title">
    <h2 id="family-documents-title">My documents</h2>
    {loading && <AppLoading label="Loading your ID card…"/>}
    {error && <p role="alert" className="error">{error} <button className="text-button" type="button" onClick={reload}>Retry</button></p>}
    {data && (data.card ? <div className="certificate-heading">
      <div><h3>Student ID card</h3><p>{data.card.serial} · Issued {dateLabel(data.card.issuedOn)}</p></div>
      <a className="button" href={url+'&print=1'} target="_blank" rel="noreferrer">Open ID card</a>
    </div> : <p>Your school hasn’t issued an ID card yet.</p>)}
  </section>;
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
  const {reload} = resource;
  const workspaceId = filters.workspaceId;
  useEffect(()=>{
    if (view!=='office') return;
    function refresh(event:Event) {
      if (event instanceof CustomEvent && event.detail===workspaceId) {
        setPage(0);
        reload();
      }
    }
    window.addEventListener(studentIdCardChanged,refresh);
    return ()=>window.removeEventListener(studentIdCardChanged,refresh);
  },[reload,view,workspaceId]);

  function open(action:EditAction,record?:CertificateRecord) {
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
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,...filters,
        id:editor.id,revision:editor.record?.revision ?? 0,action:editor.action,
      })});
      setMessage(editor.action==='issue' && editor.record?.kind==='id_card' ? 'Student ID card issued.' : actions[editor.action].success);
      if (editor.action==='request') setPage(0);
      setEditor(undefined);
      if (view==='office' && (fields.kind==='id_card' || editor.record?.kind==='id_card'))
        window.dispatchEvent(new CustomEvent(studentIdCardChanged,{detail:workspaceId}));
      else reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The certificate could not be updated.');
    } finally {setBusy(false)}
  }

  return <section className={(view==='guardian'?'family-panel':'staff-card')+' certificate-panel'} id={id} aria-labelledby={id+'-title'}>
    <div className="certificate-heading">
      <div><h2 id={id+'-title'}>{queueTitles[view]}</h2>
        <p className="certificate-intro">{queueIntros[view]}</p></div>
      {canRequest && data && <button className="button primary" type="button" disabled={view==='office'&&!data.students?.length}
        onClick={()=>open('request')}>Request certificate</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {resource.loading && !data && <AppLoading label="Loading certificate requests…"/>}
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
        {record.classReview==='approved' && <p>Approved by class teacher</p>}
        {record.classReviewNote && <p className="certificate-note"><strong>Class teacher’s note</strong> {record.classReviewNote}</p>}
        {record.approver && <p>{record.stage==='declined'?'Reviewed by':'Approved by'} {record.approver}{record.approverRole?', '+record.approverRole:''}</p>}
        {record.decisionNote && <p className="certificate-note">{record.decisionNote}</p>}
        <div className="certificate-actions">
          {view==='finance' && !record.finance && <button className="button" type="button" onClick={()=>open('clear_finance',record)}>Confirm fee clearance</button>}
          {view==='library' && !record.library && <button className="button" type="button" onClick={()=>open('clear_library',record)}>Confirm library clearance</button>}
          {view==='office' && record.stage==='approved' && <button className="button primary" type="button" onClick={()=>open('issue',record)}>
            {record.kind==='id_card'?'Issue ID card':'Issue certificate'}
          </button>}
          {view==='office' && ['teacher_review','clearance','approval','approved'].includes(record.stage) &&
            <button className="text-button" type="button" onClick={()=>open('cancel',record)}>Cancel request</button>}
          {record.serial && <a className="button" href={query+'&print='+encodeURIComponent(record.id)} target="_blank" rel="noreferrer">
            Open {record.serial} for printing
          </a>}
        </div>
      </li>)}</ul> : <p>{data.campusMissing?'Ask School Admin to assign you to a campus.':view==='office'?'No certificate requests yet. Use Request certificate when a family or student asks for one.':view==='principal'?'No certificates are waiting for your approval.':view==='finance'?'No certificates are waiting for fee clearance.':view==='library'?'No certificates are waiting for library clearance.':'No certificate requests yet.'}</p>}
      {(page>0 || data.hasMore) && <div className="certificate-actions">
        <button className="button" type="button" disabled={page===0||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!data.hasMore||page===10000||resource.loading} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {editor && data && <CertificateEditor editor={editor} data={data} view={view} busy={busy} error={error} onSave={save}
      onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function CertificateEditor({editor,data,view,busy,error,onSave,onClose}:{
  editor:Editor;data:CertificateQueue;view:QueueView;busy:boolean;error:string;onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,record} = editor;
  const idCard = record?.kind==='id_card';
  const title = action==='issue' && idCard ? 'Issue ID card' : actions[action].label;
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
            {Object.entries(certificateKinds).filter(([value])=>view==='office'||value!=='id_card')
              .map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Reason for request (optional)"><textarea name="note" rows={3} maxLength={300}/></Field>
        </>}
        {action==='clear_finance' && <p>The ledger will check this student’s outstanding fee balance.</p>}
        {action==='clear_library' && <p>{record?.kind==='transfer' || record?.kind==='character'
          ?'Return any open library loans before clearing this certificate request.'
          :'Confirm that you have reviewed the student’s library record.'}</p>}
        {action==='issue' && <>
          <p>The register will assign {idCard?'an ID card number':'a certificate number'} and save the student details as of today.</p>
          {record?.kind==='transfer' && <Field label="Leaving date"><input name="departureOn" type="date" max={data.today} required/></Field>}
        </>}
        {action==='cancel' && <p>The register will keep this request in its history as cancelled.</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':title}</button>
      </div>
    </form>
  </Modal>;
}
