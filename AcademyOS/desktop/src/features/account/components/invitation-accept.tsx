'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {MacStepper} from '@/shared/ui/mac-stepper';
import {EntryScene,EntryWindow,MacSpinner} from '@/shared/ui/mac-entry';
import {Icon} from '@/shared/ui/icons';
import {invitationPasswordValid} from '@/features/people/lib/invitations';
import {nameInitials} from '@/shared/lib/initials';
import '@/features/account/styles/account-signup.css';
import '@/app/invite/accept/invitation.css';

export function InvitationAccept(){
 const [showPassword,setShowPassword]=useState(false),[showConfirm,setShowConfirm]=useState(false);
 const router=useRouter();const [link,setLink]=useState<{invitation:string;tokenHash:string;type:string}|null>(null),[account,setAccount]=useState<{name:string;email:string;school:string;role:string;existingAccount:boolean}|null>(null),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const q=new URLSearchParams(location.search);setLink({invitation:q.get('invitation')||'',tokenHash:q.get('token_hash')||'',type:q.get('type')||'invite'})},[]);
 async function submit(event:FormEvent){event.preventDefault();if(!link||busy)return;setError('');
  if(account&&!account.existingAccount&&(!invitationPasswordValid(password)||password!==confirm)){setError('Use matching passwords with at least 8 characters, a letter and a number.');return}
  setBusy(true);try{
   const response=await fetch('/api/invitations/accept',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account?{invitation:link.invitation,action:account.existingAccount?'accept-existing':'accept',password}:{...link,action:'verify'})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||'We couldn’t complete your invitation. Try again in a moment.');
   history.replaceState(history.state,'','/invite/accept?invitation='+encodeURIComponent(link.invitation));
   if(result.accepted){setPassword('');setConfirm('');router.replace(['/teacher','/director'].includes(result.destination)?result.destination:'/staff');router.refresh();return}
   setAccount(result);setLink({...link,tokenHash:''});
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const requirements=[{label:'8+ characters',met:password.length>=8},{label:'A letter',met:/[a-z]/i.test(password)},{label:'A number',met:/[0-9]/.test(password)}];
 const initials=account?nameInitials(account.name,{upper:false}):'';
 const missingLink=!!link&&!link.invitation;
 return <EntryScene className="invitation-page">
  <main className="mac-entry-stage" id="main">
   <EntryWindow title="Invitation" size="md">
    <section className="account-signup-form invitation-card" data-ui="mac" aria-labelledby="invitation-title">
     <MacStepper steps={['Verify email',account?(account.existingAccount?'Join school':'Set password'):'Join school','Open workspace']}
       current={account?1:0} label="Joining your school"/>
     <div className="invitation-heading">
      <span className="invitation-symbol" aria-hidden="true"><Icon name={account?'shield':'mail'} size={22}/></span>
      <h1 id="invitation-title">{account?(account.existingAccount?'Join your school':'Set your password'):missingLink?'Open your invitation link':'Your school is waiting'}</h1>
      <p>{account?<>Welcome, {account.name.split(' ')[0]}. {account.existingAccount ? 'Accept your invitation to join' : 'Create a password to join'} <strong>{account.school}</strong>.</>
       :missingLink?'This page opens from the link in your invitation email. Use that link, or ask your school office to send a new one.'
       :'Your team, your classes and your school day in one place. Confirm your invitation to get started.'}</p>
     </div>
     {account&&<div className="invitation-account"><span className="invitation-avatar" aria-hidden="true">{initials}</span><div><strong>{account.email}</strong><span>{account.role} · {account.school}</span></div><span className="invitation-verified"><Icon name="check" size={13}/>Verified</span></div>}
     {missingLink&&!account?<Link className="account-signup-submit" href="/login">Back to sign in<Icon name="arrow" size={15}/></Link>:<form onSubmit={submit} aria-busy={busy}>
      {account&&!account.existingAccount&&<>
       <div className="account-signup-field"><label htmlFor="invite-password">New password</label><div className="account-signup-input"><Icon name="shield" size={15}/><input id="invite-password" type={showPassword?'text':'password'} autoComplete="new-password" placeholder="Create a password" required minLength={8} maxLength={128} aria-describedby="password-requirements" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/><button className="account-signup-eye" type="button" aria-label={showPassword?'Hide new password':'Show new password'} aria-pressed={showPassword} disabled={busy} onClick={()=>setShowPassword(!showPassword)}><PasswordEye visible={showPassword}/></button></div>
        <ul className="invitation-requirements" id="password-requirements">{requirements.map(item=><li key={item.label} className={item.met?'met':''}><span aria-hidden="true">{item.met?<Icon name="check" size={10}/>:null}</span>{item.label}{item.met&&<span className="signup-sr-only"> met</span>}</li>)}</ul>
       </div>
       <div className="account-signup-field"><label htmlFor="invite-confirm">Confirm password</label><div className="account-signup-input" data-invalid={!!confirm&&confirm!==password}><Icon name="shield" size={15}/><input id="invite-confirm" type={showConfirm?'text':'password'} autoComplete="new-password" placeholder="Enter your password again" required minLength={8} maxLength={128} value={confirm} disabled={busy} aria-describedby={confirm?'password-match':undefined} onChange={e=>setConfirm(e.target.value)}/><button className="account-signup-eye" type="button" aria-label={showConfirm?'Hide confirm password':'Show confirm password'} aria-pressed={showConfirm} disabled={busy} onClick={()=>setShowConfirm(!showConfirm)}><PasswordEye visible={showConfirm}/></button></div>{confirm&&<small id="password-match" className={confirm===password?'invitation-match':'invitation-mismatch'}>{confirm===password?'Passwords match':'Passwords don’t match yet'}</small>}</div>
      </>}
      {error&&<p className="account-signup-alert" role="alert"><Icon name="warning" size={15}/><span>{error}</span></p>}
      <button className="account-signup-submit" type="submit" disabled={busy||!link?.invitation}>{busy?<><MacSpinner/>{account?'Opening your workspace…':'Checking invitation…'}</>:<>{account?(account.existingAccount?'Accept invitation':'Set password and open workspace'):'Continue with invitation'}<Icon name="arrow" size={15}/></>}</button>
     </form>}
     {missingLink&&!account?<p className="invitation-signin">Have an invite code instead? <Link href="/signup/join">Enter your code</Link></p>:<p className="invitation-signin">Already joined? <Link href="/login">Sign in</Link></p>}
     <p className="invitation-footer"><Icon name="shield" size={13}/>Your school manages your role and access.</p>
    </section>
   </EntryWindow>
  </main>
 </EntryScene>;
}
function PasswordEye({visible}:{visible:boolean}){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg>}
