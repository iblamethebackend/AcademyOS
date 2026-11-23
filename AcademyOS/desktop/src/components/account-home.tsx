'use client';

import Link from 'next/link';
import {useState} from 'react';
import {Brand} from './brand';
import {DashIcon as Icon} from './dashboard-icons';
import {Modal} from './ui';
import {ThemeToggle,useTheme} from './theme-toggle';
import './account-home.css';

export function AccountHome({email,verified,expired=false}:{email:string;verified:boolean;expired?:boolean}){
 const [open,setOpen]=useState(verified);
 const [pending,setPending]=useState<'verify'|'sign-out'|null>(null);
 const [sent,setSent]=useState(false);
 const [error,setError]=useState(expired?'This verification link has expired. Request a new email.':'');
 const {theme,toggleTheme}=useTheme();

 async function run(action:'verify'|'sign-out'){
  if(pending)return;
  setPending(action);
  setError('');
  setSent(false);
  try{
   const response=await fetch('/api/account/entry',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action}),
   });
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Try again in a moment.');
   if(action==='sign-out'){location.replace('/login');return}
   setSent(true);
  }catch(e){setError((e as Error).message)}
  finally{setPending(null)}
 }

 const choose=<div className="account-home-choices">
  <Link className="button primary" href="/signup/join"><Icon name="mail" size={17}/>I have a school invitation</Link>
  <Link className="button" href="/register-school"><Icon name="school" size={17}/>Register my school</Link>
 </div>;

 return <div className={'account-home app-entry'+(verified?' account-home-connected':'')} data-theme={theme}>
  <header className="account-home-header">
   <Brand href="/"/>
   <div className="account-home-actions">
    <ThemeToggle theme={theme} onToggle={toggleTheme}/>
    {!verified&&<button type="button" className="button account-home-verification" onClick={()=>void run('verify')} disabled={!!pending}>
     <Icon name="mail" size={16}/><span>Email verification pending</span><strong>{pending==='verify'?'Sending…':'Verify now'}</strong>
    </button>}
    <button type="button" className="button" onClick={()=>void run('sign-out')} disabled={!!pending}>Sign out</button>
   </div>
  </header>
  <main className="account-home-main">
   <h1>Your workspace</h1>
   <p className="account-home-email">{email}</p>
   {verified?<section>
    <h2>Connect to a school</h2>
    <p>Join a school that invited you or set up your own school workspace.</p>
    {choose}
   </section>:<section>
    <h2>Verify your email to continue</h2>
    <p>Use Verify now to send a link to your email address. Once verified, you can join a school or register your own.</p>
    {sent&&<div className="account-home-confirmation" role="status">
     <span className="account-home-confirmation-mark"><Icon name="check" size={17}/></span>
     <div><strong>Check your email</strong><p>Check your inbox or spam folder for your verification link.</p></div>
    </div>}
   </section>}
   {error&&<p className="account-home-error" role="alert">{error}</p>}
  </main>
  {open&&<Modal title="How would you like to get started?" eyebrow="" onClose={()=>setOpen(false)}>
   <div className="modal-body"><p>Do you have a school invitation, or would you like to register your school?</p>{choose}</div>
  </Modal>}
 </div>;
}
