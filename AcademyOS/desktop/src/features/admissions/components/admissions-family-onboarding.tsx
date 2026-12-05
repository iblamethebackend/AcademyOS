import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {
  admissionFamilyInvitePath,admissionFamilyInviteStatuses,type AdmissionFamilyLink,type AdmissionFamilyOnboarding,
} from '@/features/admissions/lib/admissions-family-onboarding';
import {familyRoleLabels,type FamilyRole} from '@/features/family-portal/lib/family-portals';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import { dateFormat } from '@/shared/lib/dates';

export function AdmissionsFamilyOnboarding({workspaceId,admissionId}:{workspaceId:string;admissionId:string}) {
  const [open,setOpen] = useState(false);
  return <details className="admissions-family-onboarding" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Family onboarding</summary>
    {open && <FamilyInvites workspaceId={workspaceId} admissionId={admissionId}/>}
  </details>;
}

type InviteEdit = {kind:'create';role:FamilyRole;id:string} | {kind:'cancel';link:AdmissionFamilyLink};

function FamilyInvites({workspaceId,admissionId}:{workspaceId:string;admissionId:string}) {
  const resource = useAcademicResource<AdmissionFamilyOnboarding>(
    admissionFamilyInvitePath+'?'+new URLSearchParams({workspaceId,admissionId}),true,
  );
  const [edit,setEdit] = useState<InviteEdit>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [issued,setIssued] = useState<{code:string;email:string}>();
  const data = resource.data;
  const hasGuardian = data?.links.some(link=>link.role==='guardian' && link.email===data.guardianEmail);
  const hasStudent = data?.links.some(link=>link.role==='student');

  function choose(next?:InviteEdit) {
    setEdit(next);
    setError('');
  }

  async function write(action:'create'|'send'|'cancel',id:string,values:{
    email:string;role?:FamilyRole;guardianConfirmed?:boolean;
  }) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    setIssued(undefined);
    try {
      const result = await academicRequest<{inviteCode?:string}>(admissionFamilyInvitePath,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,admissionId,action,id,...values}),
      });
      if (result.inviteCode) setIssued({code:result.inviteCode,email:values.email});
      else setMessage(action==='cancel'?'Invitation cancelled.':'Student access request created. A linked guardian can now consent.');
      choose();
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The invitation could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit) return;
    if (edit.kind==='cancel') {
      void write('cancel',edit.link.id,{email:edit.link.email});
      return;
    }
    const values = new FormData(event.currentTarget);
    const email = String(values.get('email') ?? '');
    void write('create',edit.id,{role:edit.role,email,guardianConfirmed:values.has('guardianConfirmed')});
  }

  const guardian = edit?.kind==='create' && edit.role==='guardian';
  return <div className="admissions-family-content">
    {message && <p role="status">{message}</p>}
    {issued && <div role="status" className="admissions-family-code">
      <p>Share this code with <strong>{issued.email}</strong>. It expires in 24 hours.</p>
      <div className="admissions-actions">
        <code>{issued.code}</code>
        <button type="button" className="button" onClick={async()=>{
          try {
            await navigator.clipboard.writeText(issued.code);
            setMessage('Invitation code copied.');
          } catch {
            setMessage('Select and copy the invitation code.');
          }
        }}>Copy invite code</button>
      </div>
    </div>}
    {resource.loading && !data && <AppLoading label="Loading family invitations…"/>}
    {resource.error && <p role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {error && !edit && <p role="alert" className="error">{error}</p>}
    {data && <>
      <div className="admissions-actions">
        {data.guardianEligible && !hasGuardian && <button type="button" className="button" disabled={busy}
          onClick={()=>choose({kind:'create',role:'guardian',id:crypto.randomUUID()})}>Invite parent or guardian</button>}
        {data.studentEligible && data.guardianEligible && !hasStudent && <button type="button" className="button" disabled={busy}
          onClick={()=>choose({kind:'create',role:'student',id:crypto.randomUUID()})}>Request student access</button>}
        <button type="button" className="text-button" disabled={busy || resource.loading} onClick={()=>{setIssued(undefined);resource.reload()}}>Refresh invitation status</button>
      </div>
      {!data.guardianEligible && <p>Enable the parent portal in school settings to invite guardians or request student access.</p>}
      {data.guardianEligible && !data.studentEligible && <p>Student access is unavailable for this grade under the school’s portal settings.</p>}
      {data.links.length ? <ul className="admissions-appointment-list">
        {data.links.map(link=>{
          const pending = link.status!=='accepted' && link.status!=='account_removed';
          const eligible = link.role==='guardian' ? data.guardianEligible : data.studentEligible;
          return <li key={link.id}>
            <div><strong>{link.email}</strong><span>{familyRoleLabels[link.role]}</span>
              <Badge tone={link.status==='accepted'?'sage':'neutral'}>{admissionFamilyInviteStatuses[link.status]}</Badge>
              {link.consentAt && <small>Guardian consent recorded {dateFormat('en-IN',{
                dateStyle:'medium',timeZone:data.timezone,
              }).format(new Date(link.consentAt))}</small>}
            </div>
            {pending && link.managed && <div className="admissions-actions">
              {eligible && link.status!=='awaiting_consent' && <button type="button" className="button" disabled={busy}
                onClick={()=>void write('send',link.id,{email:link.email})}>
                {link.status==='ready_to_invite'?'Generate student invite':'New invite code'}
              </button>}
              <button type="button" className="text-button" disabled={busy} onClick={()=>choose({kind:'cancel',link})}>Cancel invitation</button>
            </div>}
          </li>;
        })}
      </ul> : <p>No family invitations for this student yet.</p>}
    </>}
    {edit && data && <Modal title={edit.kind==='cancel'?'Cancel family invitation':guardian?'Invite parent or guardian':'Request student access'}
      eyebrow="" closeOnBackdrop={!busy} onClose={()=>{if (!busy) choose()}}>
      <form className="modal-body admissions-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          {edit.kind==='cancel' ? <p>Cancel the pending invitation for <strong>{edit.link.email}</strong>?</p> : <>
            <Field label={guardian?'Guardian email on the application':'Student email'}>
              <input type="email" name="email" maxLength={254} required
                defaultValue={guardian?data.guardianEmail:''} readOnly={guardian}/>
            </Field>
            {guardian
              ? <label className="admissions-confirmation">
                <input type="checkbox" name="guardianConfirmed" required/>
                <span>I confirmed that this email belongs to a guardian authorised to access this student’s records.</span>
              </label>
              : <p>A linked guardian must approve this email in the family portal before Admissions can issue an invite.</p>}
          </>}
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button" disabled={busy} onClick={()=>choose()}>
            {edit.kind==='cancel'?'Keep invitation':'Cancel'}
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy?'Saving…':edit.kind==='cancel'?'Confirm cancellation':guardian?'Generate guardian invite':'Request guardian consent'}
          </button>
        </div>
      </form>
    </Modal>}
  </div>;
}
