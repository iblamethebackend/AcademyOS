import Link from 'next/link';
import {Copy} from 'lucide-react';
import {useEffect,useState} from 'react';
import {DemoSignOut} from '@/features/account/components/demo-session-gate';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {WorkspaceRoleSwitcher} from '@/features/staff-shell/components/workspace-role-switcher';
import {schoolAdminRole} from '@/features/people/lib/workspace-roles';
import './workspace-profile.css';

function initials(value:string){
 return value.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
}

export function WorkspaceProfile({name,email,school,photoUrl,workspaceId,saving,onClose}:{
 name:string;email?:string;school:string;photoUrl?:string;workspaceId?:string;saving?:boolean;onClose:()=>void;
}){
 const [feedback,setFeedback]=useState<{status:'copied'|'error'}|null>(null);
 const copyStatus=feedback?.status??'idle';
 useEffect(()=>{
  if(!feedback)return;
  const resetCopy=setTimeout(()=>setFeedback(null),1500);
  return ()=>clearTimeout(resetCopy);
 },[feedback]);

 async function copyEmail(){
  if(!email)return;
  try{
   await navigator.clipboard.writeText(email);
   setFeedback({status:'copied'});
  }catch{
   setFeedback({status:'error'});
  }
 }

 return <div className="workspace-profile-body">
  <div className="workspace-profile-identity">
   <span className="workspace-profile-avatar" aria-hidden="true">
    {initials(name)}
    {photoUrl&&<img key={photoUrl} src={photoUrl} alt="" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.hidden=true}}/>}
   </span>
   <div><h3>{name}</h3><span className="workspace-profile-role"><Icon name="shield" size={14}/>{schoolAdminRole}</span></div>
  </div>
  <dl className="workspace-profile-details" aria-label="Account details">
   <div className="workspace-profile-email-row">
    <span className="workspace-profile-detail-icon" aria-hidden="true"><Icon name="mail" size={18}/></span>
    <div className="workspace-profile-field">
     <dt>Email address</dt>
     <dd>{email?<a href={'mailto:'+email} title={email}>{email}</a>:'Email not available'}</dd>
    </div>
    {email&&<button type="button" className="workspace-profile-copy" aria-label="Copy email address"
     title="Copy email address" data-copy-status={copyStatus} onClick={()=>void copyEmail()}>
     {copyStatus==='copied'?<Icon name="check" size={17}/>:<Copy size={16} strokeWidth={1.75} aria-hidden="true"/>}
     {copyStatus!=='idle'&&<span className="workspace-profile-copy-tip" aria-hidden="true">{copyStatus==='copied'?'Copied':'Couldn’t copy'}</span>}
    </button>}
   </div>
   <div>
    <span className="workspace-profile-detail-icon workspace-profile-school-initials" aria-hidden="true">{initials(school)}</span>
    <div className="workspace-profile-field"><dt>School workspace</dt><dd>{school}</dd></div>
   </div>
  </dl>
  {workspaceId&&<WorkspaceRoleSwitcher workspaceId={workspaceId} currentRole={schoolAdminRole} disabled={saving}/>}
  <span className="summary-sr-only" role="status">{copyStatus==='copied'?'Email address copied':copyStatus==='error'?'Couldn’t copy the email address':''}</span>
  <div className="workspace-profile-actions">
   <Link href="/workspace/school" className="workspace-profile-manage" onClick={onClose}>
    <span><Icon name="building" size={17}/>Manage school profile</span><Icon name="arrow" size={17}/>
   </Link>
   <DemoSignOut className="workspace-profile-signout" showProgress/>
  </div>
 </div>;
}
