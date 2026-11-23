'use client';

import Link from 'next/link';
import {useState} from 'react';
import {Brand} from './brand';
import {DashIcon as Icon} from './dashboard-icons';
import {Modal} from './ui';
import {ThemeToggle,useTheme} from './theme-toggle';
import './account-home.css';

export function AccountHome({email}:{email:string}){
 const [open,setOpen]=useState(true);
 const [signingOut,setSigningOut]=useState(false);
 const [error,setError]=useState('');
 const {theme,toggleTheme}=useTheme();

 async function signOut(){
  if(signingOut)return;
  setSigningOut(true);
  setError('');
  try{
   const response=await fetch('/api/account/entry',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'sign-out'}),
   });
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Try again in a moment.');
   location.replace('/login');
  }catch(error){
   setError((error as Error).message);
   setSigningOut(false);
  }
 }

 const choose=<div className="account-home-choices">
  <Link className="button primary" href="/signup/join"><Icon name="mail" size={17}/>I have a school invitation</Link>
  <Link className="button" href="/register-school"><Icon name="school" size={17}/>Register my school</Link>
 </div>;

 return <div className="account-home app-entry account-home-connected" data-theme={theme}>
  <header className="account-home-header">
   <Brand href="/"/>
   <div className="account-home-actions">
    <ThemeToggle theme={theme} onToggle={toggleTheme}/>
    <button type="button" className="button" onClick={signOut} disabled={signingOut}>Sign out</button>
   </div>
  </header>
  <main className="account-home-main">
   <h1>Your workspace</h1>
   <p className="account-home-email">{email}</p>
   <section>
    <h2>Connect to a school</h2>
    <p>Join a school that invited you or set up your own school workspace.</p>
    {choose}
   </section>
   {error&&<p className="account-home-error" role="alert">{error}</p>}
  </main>
  {open&&<Modal title="How would you like to get started?" eyebrow="" onClose={()=>setOpen(false)}>
   <div className="modal-body"><p>Do you have a school invitation, or would you like to register your school?</p>{choose}</div>
  </Modal>}
 </div>;
}
