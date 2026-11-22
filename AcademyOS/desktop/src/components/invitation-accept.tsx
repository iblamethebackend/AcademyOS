'use client';
import {RainbowLoader} from './ui/rainbow-loader';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Brand} from './brand';
import {Icon} from './icons';
import {invitationPasswordValid} from '@/lib/invitations';
export function InvitationAccept(){
 const [showPassword,setShowPassword]=useState(false),[showConfirm,setShowConfirm]=useState(false);
 const router=useRouter();const [link,setLink]=useState<{invitation:string;tokenHash:string;type:string}|null>(null),[account,setAccount]=useState<{name:string;email:string;school:string;role:string;existingAccount:boolean}|null>(null),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const q=new URLSearchParams(location.search);setLink({invitation:q.get('invitation')||'',tokenHash:q.get('token_hash')||'',type:q.get('type')||'invite'})},[]);
 async function submit(event:FormEvent){event.preventDefault();if(!link||busy)return;setError('');
  if(account&&!account.existingAccount&&(!invitationPasswordValid(password)||password!==confirm)){setError('Use matching passwords with at least 8 characters, a letter and a number.');return}
  setBusy(true);try{
   const response=await fetch('/api/invitations/accept',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account?{invitation:link.invitation,action:account.existingAccount?'accept-existing':'accept',password}:{...link,action:'verify'})});const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Unable to complete your invitation.');
   history.replaceState(history.state,'','/invite/accept?invitation='+encodeURIComponent(link.invitation));
   if(result.accepted){setPassword('');setConfirm('');router.replace(['/teacher','/director'].includes(result.destination)?result.destination:'/staff');router.refresh();return}
   setAccount(result);setLink({...link,tokenHash:''});
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const requirements=[{label:'8+ characters',met:password.length>=8},{label:'A letter',met:/[a-z]/i.test(password)},{label:'A number',met:/[0-9]/.test(password)}];
 const initials=account?.name.trim().split(/\s+/).map(part=>part[0]).slice(0,2).join('');
 return <main className="invitation-page app-entry">
  <header className="invitation-topbar"><Brand compact href="/"/><span><Icon name="shield" size={15}/>Secure school access</span></header>
  <div className="invitation-layout">
   <section className="invitation-card" aria-labelledby="invitation-title">
    <ol className="invitation-steps" aria-label="Joining your school">{['Verify email',account?.existingAccount?'Join school':'Set password','Your workspace'].map((step,index)=><li key={step} className={index<(account?1:0)?'complete':index===(account?1:0)?'current':''} aria-current={index===(account?1:0)?'step':undefined}><span>{index<(account?1:0)?<Icon name="check" size={12}/>:index+1}</span>{step}</li>)}</ol>
    <div className="invitation-heading"><span className="invitation-symbol"><Icon name={account?'shield':'mail'} size={24}/></span><span className="invitation-eyebrow">{account?'ONE LAST STEP':'YOU?RE INVITED'}</span><h1 id="invitation-title">{account?(account.existingAccount?'Join your school':'Set your password.'):'Your school is waiting.'}</h1><p>{account?<>Welcome, {account.name.split(' ')[0]}. {account.existingAccount ? "Accept your invitation to join" : "Create a password to join"} <strong>{account.school}</strong>.</>:'A place for your team, your work, and a calmer school day. Verify your invitation to get started.'}</p></div>
    {account&&<div className="invitation-account"><span className="invitation-avatar" aria-hidden="true">{initials}</span><div><strong>{account.email}</strong><span>{account.role} / {account.school}</span></div><span className="invitation-verified"><Icon name="check" size={13}/>Verified</span></div>}
    <form onSubmit={submit} aria-busy={busy}>
     {account&&!account.existingAccount&&<>
      <div className="invitation-field"><label htmlFor="invite-password">New password</label><div className="invitation-input"><Icon name="shield" size={18}/><input id="invite-password" type={showPassword?'text':'password'} autoComplete="new-password" placeholder="Create a password" required minLength={8} maxLength={128} aria-describedby="password-requirements" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/><button className="invitation-reveal" type="button" aria-label={showPassword?'Hide new password':'Show new password'} aria-pressed={showPassword} disabled={busy} onClick={()=>setShowPassword(!showPassword)}><PasswordEye visible={showPassword}/></button></div>
       <ul className="invitation-requirements" id="password-requirements">{requirements.map(item=><li key={item.label} className={item.met?'met':''}><span aria-hidden="true">{item.met?<Icon name="check" size={11}/>:<span className="requirement-dot"/>}</span>{item.label}{item.met&&<span className="sr-only"> met</span>}</li>)}</ul>
      </div>
      <div className="invitation-field"><label htmlFor="invite-confirm">Confirm password</label><div className="invitation-input"><Icon name="shield" size={18}/><input id="invite-confirm" type={showConfirm?'text':'password'} autoComplete="new-password" placeholder="Enter your password again" required minLength={8} maxLength={128} value={confirm} disabled={busy} aria-describedby={confirm?'password-match':undefined} onChange={e=>setConfirm(e.target.value)}/><button className="invitation-reveal" type="button" aria-label={showConfirm?'Hide confirm password':'Show confirm password'} aria-pressed={showConfirm} disabled={busy} onClick={()=>setShowConfirm(!showConfirm)}><PasswordEye visible={showConfirm}/></button></div>{confirm&&<small id="password-match" className={confirm===password?'invitation-match':'invitation-mismatch'}>{confirm===password?'Passwords match':'Passwords don?t match yet'}</small>}</div>
     </>}
     {error&&<p className="invitation-error" role="alert"><Icon name="warning" size={17}/><span>{error}</span></p>}
     <button className="invitation-submit" type="submit" disabled={busy||!link?.invitation}>{busy?<><RainbowLoader size="inline"/>{account?'Opening your workspace?':'Verifying invitation?'}</>:<>{account?(account.existingAccount?'Accept invitation':'Set password & enter dashboard'):'Continue with invitation'}<Icon name="arrow" size={17}/></>}</button>
    </form>
    <p className="invitation-signin">Already joined? <Link href="/login">Sign in <Icon name="arrow" size={13}/></Link></p>
   </section>
   <p className="invitation-footer"><Icon name="shield" size={14}/>Your school manages your role and access.</p>
  </div>
  <footer className="invitation-bottom"><span>AcademyOS</span><span>A smarter campus. A calmer day.</span></footer>
 </main>;
}
function PasswordEye({visible}:{visible:boolean}){return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg>}
