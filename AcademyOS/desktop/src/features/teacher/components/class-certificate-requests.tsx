'use client';

import {useRef,useState,type FormEvent} from 'react';
import {certificateKinds,classCertificateReviewLabels,type ClassCertificateQueue} from '@/features/front-office/lib/certificates';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/front-office/components/certificate-requests.css';

const endpoint = '/api/teacher/certificates';
type RequestRecord = ClassCertificateQueue['records'][number];
const reviewTones = {pending:'sand',approved:'sage',declined:'rose'};

export function ClassCertificateRequests({workspaceId,classId}:{workspaceId:string;classId:string}) {
  const [page,setPage] = useState(0);
  const [view,setView] = useState('pending');
  const [selected,setSelected] = useState<RequestRecord>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = new URLSearchParams({workspaceId,classId,review:view,page:String(page)});
  const resource = useAcademicResource<ClassCertificateQueue>(endpoint+'?'+query,true);

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const decision = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value;
    if (!selected || busy || (decision!=='approved' && decision!=='declined')) return;
    const note = new FormData(event.currentTarget).get('note');
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,classId,id:selected.id,revision:selected.revision,decision,note,
      })});
      setSelected(undefined);
      setNotice(decision==='approved'?'Request approved and sent for clearance.':'Certificate request declined.');
      setPage(0);
      resource.reload();
      requestAnimationFrame(()=>heading.current?.focus());
    } catch (caught) {
      setError((caught as Error).message);
      resource.reload();
    } finally {setBusy(false)}
  }

  return <section className="tr-panel certificate-panel class-certificate-panel" aria-labelledby="class-certificate-requests-title">
    <div className="certificate-heading">
      <h2 id="class-certificate-requests-title" ref={heading} tabIndex={-1}>Certificate requests</h2>
      <select className="class-certificate-filter" aria-label="Show certificate requests" value={view}
        onChange={event=>{setView(event.target.value);setPage(0);setNotice('')}}>
        <option value="pending">Pending</option>
        <option value="reviewed">Reviewed</option>
      </select>
    </div>
    {notice && <p role="status">{notice}</p>}
    {resource.loading && !resource.data && <p role="status">Loading certificate requests…</p>}
    {resource.error && <p className="error" role="alert">{resource.error} <button type="button" className="text-button"
      onClick={resource.reload}>Retry</button></p>}
    {resource.data && <>
      {resource.data.records.length ? <ul className="certificate-list">
        {resource.data.records.map(record=><li key={record.id}>
          <div className="certificate-heading">
            <div>
              <h3>{record.student}</h3>
              <p>{certificateKinds[record.kind]} · {record.admissionNo}</p>
              <small>Requested {dateLabel(record.requestedOn,{day:'numeric',month:'short',year:'numeric'})}</small>
            </div>
            <Badge tone={reviewTones[record.classReview]}>{classCertificateReviewLabels[record.classReview]}</Badge>
          </div>
          {record.note && <p className="certificate-note">{record.note}</p>}
          {record.classReviewNote && <p className="certificate-note"><strong>Note for the parent</strong> {record.classReviewNote}</p>}
          {record.classReview==='pending' && <div className="certificate-actions">
            <button className="button" type="button" disabled={resource.loading}
              aria-label={'Review '+certificateKinds[record.kind].toLowerCase()+' request for '+record.student}
              onClick={event=>{trigger.current=event.currentTarget;setError('');setSelected(record)}}>Review</button>
          </div>}
        </li>)}
      </ul> : <p>{view==='pending'?'No certificate requests to review for this class.':'No reviewed certificate requests for this class.'}</p>}
      {(page>0 || resource.data.hasMore) && <div className="certificate-actions">
        <button className="button" type="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!resource.data.hasMore||page===10000||resource.loading}
          onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {selected && <Modal title="Review certificate request" eyebrow="" returnFocus={trigger} closeOnBackdrop={!busy}
      onClose={()=>{if(!busy)setSelected(undefined)}}>
      <form className="modal-body certificate-form" onSubmit={save}>
        <p><strong>{selected.student}</strong> · {certificateKinds[selected.kind]}</p>
        {selected.note && <p className="certificate-note">{selected.note}</p>}
        <Field label="Note for the parent (optional)"><textarea name="note" rows={3} maxLength={300} disabled={busy}/></Field>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="submit" value="declined" disabled={busy}>Decline</button>
          <button className="button primary" type="submit" value="approved" disabled={busy}>Approve</button>
          {busy && <span role="status">Saving decision…</span>}
        </div>
      </form>
    </Modal>}
  </section>;
}
