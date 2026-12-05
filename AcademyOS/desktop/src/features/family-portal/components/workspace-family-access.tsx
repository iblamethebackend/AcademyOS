'use client';

import {useState,type FormEvent} from 'react';
import {familyRoleLabels,type FamilyAdminLink,type FamilyRole} from '@/features/family-portal/lib/family-portals';
import type {Student} from '@/features/school-setup/lib/model';
import {Badge,Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './family-portal.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/workspace/family-access';
type Access = {links:FamilyAdminLink[]; guardian:boolean; student:boolean};

export function WorkspaceFamilyAccess({workspaceId,students}:{workspaceId:string;students:Student[]}) {
  const [studentId,setStudent] = useState('');
  return <section className="people-results family-admin" aria-labelledby="family-admin-heading">
    <div className="people-tools">
      <div><h2 id="family-admin-heading">Family access</h2><p>Approve a parent, guardian or student email for a specific student record.</p></div>
    </div>
    {students.length ? <Field label="Student record"><select value={studentId} onChange={event=>setStudent(event.target.value)}>
      <option value="">Select a student</option>
      {students.map(student=><option key={student.id} value={student.id}>{student.name} · {student.admissionNo} · {student.grade}</option>)}
    </select></Field> : <p>Import a student record before approving access.</p>}
    {studentId && <StudentLinks key={studentId} workspaceId={workspaceId} studentId={studentId}/>}
  </section>;
}

function StudentLinks({workspaceId,studentId}:{workspaceId:string;studentId:string}) {
  const resource = useAcademicResource<Access>(endpoint+'?'+new URLSearchParams({workspaceId,studentId}));
  const [adding,setAdding] = useState('');
  const [revoking,setRevoking] = useState<FamilyAdminLink>();
  const [email,setEmail] = useState('');
  const [role,setRole] = useState<FamilyRole>('guardian');
  const [approved,setApproved] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [issuedCode,setIssuedCode]=useState('');
  const [busy,setBusy] = useState(false);
  const access = resource.data;
  async function write(action:'add'|'revoke'|'resend',id:string,link?:FamilyAdminLink) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result=await academicRequest<{inviteCode?:string}>(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,studentId,action,id,email:link?.email??email,role:link?.role??role,approved})});
      setIssuedCode(result.inviteCode??'');
      setAdding('');
      setRevoking(undefined);
      setMessage(action==='revoke'?'Access revoked.':'Share the invitation code with the approved person.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Access could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  function openForm(options:Access) {
    setRole(options.guardian?'guardian':'student');
    setEmail('');
    setApproved(false);
    setError('');
    setMessage('');
    setAdding(crypto.randomUUID());
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL('/family',location.origin).href);
      setMessage('Family portal link copied.');
    } catch {
      setMessage('Open the family portal link and copy its address.');
    }
  }

  return <>
    <div className="family-admin-actions">
      {access && (access.guardian || access.student) && !adding && !revoking &&
        <button className="button primary" type="button" onClick={()=>openForm(access)}>Approve access</button>}
      <button className="text-button" type="button" onClick={()=>void copyLink()}>Copy portal link</button>
      <a className="text-button" href="/family" target="_blank" rel="noreferrer">Open family portal</a>
    </div>
    {message && <p role="status">{message}</p>}
    {issuedCode&&<div className="family-admin-actions">
      <code>{issuedCode}</code>
      <button type="button" className="text-button" onClick={async()=>{
       try{await navigator.clipboard.writeText(issuedCode);setMessage('Invitation code copied.')}
       catch{setMessage('Select the invitation code and copy it.')}
      }}>Copy invite code</button>
    </div>}
    {resource.loading && <AppLoading label="Loading access links…"/>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {access && !access.guardian && !access.student && <p>Family access is disabled for this student under Appearance &amp; portals.</p>}
    {adding && access && <form className="family-admin-form" onSubmit={(event:FormEvent)=>{event.preventDefault();if (approved) void write('add',adding)}}>
      <fieldset disabled={busy}>
        <Field label="Portal role"><select value={role} onChange={event=>{setRole(event.target.value as FamilyRole);setApproved(false)}}>
          {access.guardian && <option value="guardian">Parent / guardian</option>}
          {access.student && <option value="student">Student</option>}
        </select></Field>
        <Field label="Approved email"><input type="email" maxLength={254} value={email} required onChange={event=>{setEmail(event.target.value);setApproved(false)}}/></Field>
        <label className="family-check"><input type="checkbox" checked={approved} onChange={event=>setApproved(event.target.checked)}/>
          <span>{role==='student'?'I verified the student email and have guardian permission to enable this student account.'
            :'I verified that this parent or guardian may access this student’s school records.'}</span>
        </label>
      </fieldset>
      <div className="family-admin-actions">
        <button type="button" className="button" onClick={()=>{setAdding('');setError('')}} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || !approved}>{busy?'Approving…':'Save access'}</button>
      </div>
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
    {access && (access.links.length ? <ul className="family-list">{access.links.map(link=><li key={link.id} className="family-link-row">
      <div><strong>{link.email}</strong><small>{familyRoleLabels[link.role]}</small></div><Badge tone={link.status==='Active'?'sage':'neutral'}>{link.status}</Badge>
      {link.status==='Awaiting acceptance'&&!revoking&&<button type="button" className="button" disabled={busy||!!adding}
       onClick={()=>void write('resend',link.id,link)}>New invite code</button>}
      {revoking?.id===link.id ? <div className="family-admin-actions">
        <button className="button" type="button" onClick={()=>{setRevoking(undefined);setError('')}} disabled={busy}>Keep access</button>
        <button className="button primary" type="button" onClick={()=>void write('revoke',link.id)} disabled={busy}>Confirm revoke</button>
      </div> : <button className="button" type="button" disabled={busy || !!adding || !!revoking}
        onClick={()=>{setError('');setRevoking(link)}}>Revoke access</button>}
    </li>)}</ul> : <p>No approved portal links for this student.</p>)}
  </>;
}
