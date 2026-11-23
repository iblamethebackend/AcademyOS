'use client';
import {useState,type FormEvent,type RefObject} from 'react';
import {InvitePicker} from './invite-picker';
import {id,roles} from '@/lib/model';
import {departmentInfo} from '@/lib/workspace';
import {invitationDepartment,normalizeDepartmentName,suggestedDepartmentPrefix} from '@/lib/invitation-department';
import {useSetup} from './setup-context';
import {Modal} from './ui';
import {DashIcon as Icon} from './dashboard-icons';
import './workspace-invite.css';

export function InvitationCode({code,email}:{code:string;email:string}){
 const [copied,setCopied]=useState(false);
 return <div className="invite-code">
  <p>Share this code with <strong>{email}</strong>. They’ll need to sign in with that address.</p>
  <label htmlFor="staff-invitation-code">School invitation code</label>
  <div className="invite-code-controls">
   <input id="staff-invitation-code" value={code} readOnly onFocus={event=>event.currentTarget.select()}/>
   <button className="invite-cancel" type="button" onClick={async()=>{
    try{await navigator.clipboard.writeText(code);setCopied(true);}
    catch{document.getElementById('staff-invitation-code')?.focus();}
   }}>{copied?'Copied':'Copy code'}</button>
  </div>
  <span className="sr-only" role="status">{copied?'Invitation code copied':''}</span>
 </div>;
}
export function WorkspaceInvite({role='Teacher',departmentId='',onClose,anchor,returnFocus,dialogId}:{
 role?:string;departmentId?:string;onClose:()=>void;
 anchor?:RefObject<HTMLElement|null>;returnFocus?:RefObject<HTMLElement|null>;dialogId?:string;
}){
 const {state,update,saving,storageError,cloud,workspaceId,revision,syncCloud,notify}=useSetup();
 const departments=state.departments||[];
 const suggestions=Object.keys(departmentInfo).filter(name=>!departments.some(department=>normalizeDepartmentName(department.name)===normalizeDepartmentName(name)));
 const [draft,setDraft]=useState({name:'',email:'',role,departmentId});
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [code,setCode]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();
  if(saving||storageError||busy||code)return;
  if(!draft.name.trim()){setError('Enter your teammate’s name.');return;}
  if(state.members.some(member=>member.email.toLowerCase()===draft.email.trim().toLowerCase()&&member.status==='Active')){
   setError('This email is already in the school roster. Review its existing invitation in People & invitations.');
   return;
  }
  if(cloud){
   setBusy(true);
   setError('');
   try{
    const response=await fetch('/api/invitations',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({...draft,workspaceId,revision}),
    });
    const result=await response.json();
    if(result.workspace)syncCloud?.(result.workspace);
    if(typeof result.inviteCode==='string')setCode(result.inviteCode);
    if(!response.ok)throw new Error(result.error||'The invitation could not be sent.');
    notify(result.message);
    if(!result.inviteCode)onClose();
   }catch(error){setError((error as Error).message);}
   finally{setBusy(false);}
   return;
  }
  let assignment:ReturnType<typeof invitationDepartment>;
  try{assignment=invitationDepartment(departments,draft.departmentId);}
  catch(error){setError((error as Error).message);return;}
  update(current=>({...current,departments:assignment.departments,members:[...current.members,{
   ...draft,departmentId:assignment.departmentId,id:id(),name:draft.name.trim(),email:draft.email.trim().toLowerCase(),status:'Invited',
  }]}),'Invitation prepared for '+draft.name.trim()+'. No email sent.');
  onClose();
 }
 const departmentOptions=[
  {value:'',label:'No department assigned'},
  ...departments.map(d=>({value:d.id,label:d.name,group:'School departments'})),
  ...suggestions.map(name=>({value:suggestedDepartmentPrefix+name,label:name,group:'Suggested departments',disabled:departments.length>=100})),
 ];
 return <Modal title={code?'School invitation code':'Invite a teammate'} eyebrow={state.school.name} className="workspace-invite-modal" onClose={onClose} closeOnBackdrop={!!anchor&&!busy} anchor={anchor} returnFocus={returnFocus} dialogId={dialogId} workspaceMotion={!!anchor}>
  {code?<><div className="invite-body">
   {error&&<p className="invite-error" role="alert"><Icon name="warning" size={17}/>{error}</p>}
   <InvitationCode email={draft.email.trim()} code={code}/>
  </div><div className="invite-actions"><button className="invite-submit" type="button" onClick={onClose}>Done</button></div></>
  :<form className="invite-form" onSubmit={submit} aria-busy={busy}>
   <div className="invite-body"><fieldset><legend>Contact details</legend><div className="invite-field-grid">
   <label className="invite-field"><span>Full name</span><div className="invite-control" data-input-frame><Icon name="people" size={17}/><input disabled={busy} aria-label="Teammate name" autoFocus autoComplete="name" required maxLength={70} placeholder="e.g. Priya Sharma" value={draft.name} onChange={e=>{setDraft({...draft,name:e.target.value});setError('')}}/></div></label>
   <label className="invite-field"><span>Work email</span><div className="invite-control" data-input-frame><Icon name="mail" size={17}/><input disabled={busy} aria-label="Teammate email" required type="email" autoComplete="email" maxLength={254} placeholder="name@school.com" value={draft.email} onChange={e=>{setDraft({...draft,email:e.target.value});setError('')}}/></div></label>
   </div></fieldset>
   <fieldset><legend>School access</legend><div className="invite-field-grid">
   <InvitePicker label="Workspace role" listLabel="Workspace roles" options={roles.map(role=>({value:role,label:role}))} value={draft.role} disabled={busy} onChange={role=>setDraft({...draft,role})}/>
   <InvitePicker label="Department" listLabel="Departments" optional options={departmentOptions}
    value={draft.departmentId} disabled={busy||!!saving||storageError} onChange={departmentId=>{setDraft({...draft,departmentId});setError('')}}/>
   </div>
   {draft.role==='Director'&&<p className="invite-department-note">Directors can view teachers and their assigned work across the school.</p>}
   {draft.departmentId.startsWith(suggestedDepartmentPrefix)&&<p className="invite-department-note">This department will be added to your school with the invitation.</p>}
   </fieldset>
   {error&&<p className="invite-error" role="alert"><Icon name="warning" size={17}/>{error}</p>}
   <p className="invite-preview-note"><Icon name="mail" size={16}/>{cloud?'Your teammate will receive an email to verify their address and set a password.':'Preview mode saves the invitation in this browser. No email is sent.'}</p>
   </div>
   <div className="invite-actions"><button className="invite-cancel" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="invite-submit" type="submit" disabled={busy||!!saving||storageError}>{busy?'Sending invitation...':cloud?'Send invitation':'Prepare invitation'}<Icon name="arrow" size={16}/></button></div>
  </form>}
 </Modal>
}
