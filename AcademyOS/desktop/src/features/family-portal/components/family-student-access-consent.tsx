import {useState,type FormEvent} from 'react';
import {studentAccessConsentPath,type StudentAccessConsent} from '@/features/admissions/lib/admissions-family-onboarding';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

export function FamilyStudentAccessConsent({link,child}:{link:string;child:string}) {
  const resource = useAcademicResource<StudentAccessConsent>(studentAccessConsentPath+'?'+new URLSearchParams({link}));
  const [confirmed,setConfirmed] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const request = resource.data?.request;
  if (!request && !resource.error) return null;

  async function consent(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || busy || !request) return;
    setBusy(true);
    setError('');
    try {
      await academicRequest(studentAccessConsentPath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({link,invite:request.id,consent:true}),
      });
      setConfirmed(false);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your consent could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="family-panel" aria-labelledby="family-student-access-title">
    <h2 id="family-student-access-title">Student portal access</h2>
    {resource.error && <p role="alert" className="error">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {request && (request.consented
      ? <p role="status">Consent recorded for <strong>{request.email}</strong>. Admissions can now invite {child}.</p>
      : <form className="family-consent" onSubmit={consent}>
        <p>Admissions requested student access for {child} at <strong>{request.email}</strong>. Contact Admissions if the email needs correcting.</p>
        <label className="family-check"><input type="checkbox" checked={confirmed} disabled={busy} required
          onChange={event=>setConfirmed(event.target.checked)}/>
          <span>I give permission for {child} to use the student portal with this email.</span>
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" className="button primary" disabled={busy || !confirmed}>{busy?'Saving…':'Give consent'}</button>
      </form>)}
  </section>;
}
