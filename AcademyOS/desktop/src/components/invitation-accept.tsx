'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Brand} from './brand';
import {invitationPasswordValid} from '@/lib/invitations';
export function InvitationAccept(){
 const router=useRouter();const [link,setLink]=useState<{invitation:string;tokenHash:string;type:string}|null>(null),[account,setAccount]=useState<{name:string;email:string;school:string;role:string}|null>(null),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const q=new URLSearchParams(location.search);setLink({invitation:q.get('invitation')||'',tokenHash:q.get('token_hash')||'',type:q.get('type')||'invite'})},[]);
 async function submit(event:FormEvent){event.preventDefault();if(!link||busy)return;setError('');
  if(account&&(!invitationPasswordValid(password)||password!==confirm)){setError('Use matching passwords with at least 8 characters, a letter and a number.');return}
  setBusy(true);try{
   const response=await fetch('/api/invitations/accept',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account?{invitation:link.invitation,action:'accept',password}:{...link,action:'verify'})});const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Unable to complete your invitation.');
   history.replaceState(history.state,'','/invite/accept?invitation='+encodeURIComponent(link.invitation));
   if(result.accepted){setPassword('');setConfirm('');router.replace('/staff');router.refresh();return}
   setAccount(result);setLink({...link,tokenHash:''});
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <main className="invitation-page"><Brand href="/"/><section className="invitation-card"><span className="invitation-eyebrow">YOUR SCHOOL INVITATION</span><h1>{account?'Make yourself at home.':'Your next chapter starts here.'}</h1><p>{account?<>Welcome, {account.name}. Set your password to join <strong>{account.school}</strong>.</>:'Verify your invitation, choose a password, and open your school dashboard.'}</p>{account&&<div className="invitation-account"><strong>{account.email}</strong><span>{account.role} · {account.school}</span></div>}<form onSubmit={submit} aria-busy={busy}>{account&&<><label>New password<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm password<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirm} disabled={busy} onChange={e=>setConfirm(e.target.value)}/></label><small>At least 8 characters, including a letter and a number.</small></>}{error&&<p className="invitation-error" role="alert">{error}</p>}<button type="submit" disabled={busy||!link?.invitation}>{busy?'Please wait…':account?'Set password & enter dashboard':'Continue with invitation'}</button></form><Link href="/login">Already joined? Sign in</Link></section><p className="invitation-footer">Your school manages your role and access.</p></main>;
}
