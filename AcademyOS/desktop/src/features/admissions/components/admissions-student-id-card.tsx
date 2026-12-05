import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useState,type FormEvent} from 'react';
import {admissionIdCardPath,studentIdCardChanged,type AdmissionIdCard} from '@/features/admissions/lib/admissions-id-card';
import {certificateStages,staffCertificatesPath} from '@/features/front-office/lib/certificates';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

export function AdmissionsStudentIdCard({workspaceId,admissionId}:{workspaceId:string;admissionId:string}) {
  const {data,error,loading,reload} = useAcademicResource<AdmissionIdCard>(
    admissionIdCardPath+'?'+new URLSearchParams({workspaceId,admissionId}),true,
  );
  const [requestId,setRequestId] = useState('');
  const [busy,setBusy] = useState(false);
  const [submitError,setSubmitError] = useState('');
  const [saved,setSaved] = useState(false);

  useEffect(()=>{
    function refresh(event:Event) {
      if (event instanceof CustomEvent && event.detail===workspaceId) reload();
    }
    window.addEventListener(studentIdCardChanged,refresh);
    return ()=>window.removeEventListener(studentIdCardChanged,refresh);
  },[reload,workspaceId]);

  function edit(id:string) {
    setSubmitError('');
    setRequestId(id);
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestId || busy || loading || error || !data?.available || !data.canRequest) return;
    setBusy(true);
    setSubmitError('');
    setSaved(false);
    try {
      const note = new FormData(event.currentTarget).get('note') ?? '';
      await academicRequest(admissionIdCardPath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,admissionId,id:requestId,note}),
      });
      edit('');
      setSaved(true);
      window.dispatchEvent(new CustomEvent(studentIdCardChanged,{detail:workspaceId}));
    } catch (caught) {
      setSubmitError(caught instanceof Error ? caught.message : 'The ID card request could not be saved.');
      reload();
    } finally {setBusy(false)}
  }

  const details = data?.available ? data : null;
  const card = details?.card;
  const printUrl = card?.stage==='issued' && details?.canOpenRegister
    ? staffCertificatesPath+'?'+new URLSearchParams({workspaceId,view:'office',print:card.id})
    : null;
  return <section className="admissions-id-card" aria-label="Student ID card">
    <div className="admissions-actions">
      <h3>Student ID card</h3>
      {details && <Badge tone={card?.stage==='issued'?'sage':'neutral'}>
        {card ? certificateStages[card.stage] : details.hasOtherCampusRequest ? 'Active request' : 'Not requested'}
      </Badge>}
    </div>
    {loading && !data && <AppLoading label="Loading ID card status…"/>}
    {error && <p role="alert">{error} <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {saved && <p role="status">ID card request submitted for approval.</p>}
    {data && !data.available && <p>ID card status is available to staff assigned to this student’s campus.</p>}
    {details && <>
      {card?.serial && <p>{card.serial}{card.issuedOn && <> · Issued {dateLabel(card.issuedOn)}</>}</p>}
      {details.hasOtherCampusRequest && <p>Front Office must resolve the active request before starting another.</p>}
      <div className="admissions-actions">
        {details.canRequest && <button type="button" className="button" disabled={loading || !!error}
          onClick={()=>edit(crypto.randomUUID())}>Request ID card</button>}
        {printUrl && <a className="button" href={printUrl} target="_blank" rel="noreferrer">Open ID card for printing</a>}
        {details.canOpenRegister && (card?.stage==='approval' || card?.stage==='approved') &&
          <a className="text-button" href="#staff-certificates">Open certificate register</a>}
        {!error && <button type="button" className="text-button" disabled={loading || busy}
          onClick={reload}>Refresh status</button>}
      </div>
    </>}
    {requestId && details && <Modal title="Request student ID card" eyebrow="" closeOnBackdrop={!busy}
      onClose={()=>{if (!busy) edit('')}}>
      <form className="modal-body admissions-form" onSubmit={submit}>
        <dl className="admissions-checklist">
          <div><dt>Student</dt><dd>{details.student}</dd></div>
          <div><dt>Admission number</dt><dd>{details.admissionNo}</dd></div>
          <div><dt>Grade</dt><dd>{details.grade}</dd></div>
          <div><dt>Campus</dt><dd>{details.campus}</dd></div>
        </dl>
        <Field label="Note for reviewer (optional)"><textarea name="note" maxLength={300} rows={3} disabled={busy}/></Field>
        {submitError && <p role="alert" className="error">{submitError}</p>}
        {error && <p role="alert">{error} <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
        <div className="form-actions">
          <button type="button" className="button" disabled={busy} onClick={()=>edit('')}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || loading || !!error || !details.canRequest}>
            {busy?'Submitting…':'Request ID card'}
          </button>
        </div>
      </form>
    </Modal>}
  </section>;
}
