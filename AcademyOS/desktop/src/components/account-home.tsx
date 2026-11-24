'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {ArrowRight, Mail} from 'lucide-react';
import {Brand} from './brand';
import {ThemeToggle,useTheme} from './theme-toggle';
import {RainbowLoader} from './ui/rainbow-loader';
import './account-signup.css';
import './account-signup-mac.css';
import './account-home.css';

async function joinSchool(action:'join-matching'|'join-code',code?:string,signal?:AbortSignal){
 const response=await fetch('/api/invitations/accept',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({action,code}),signal,
 });
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||'We couldn’t join your school. Please try again.');
 if(result.destination)location.replace(result.destination);
 return result;
}

export function AccountHome({email,autoMatch,invitationCode}:{email:string;autoMatch:boolean;invitationCode?:string}){
 const [signingOut,setSigningOut]=useState(false);
 const [error,setError]=useState('');
 const [matching,setMatching]=useState(autoMatch);
 const [submitting,setSubmitting]=useState(false);
 const [multiple,setMultiple]=useState(false);
 const {theme,toggleTheme}=useTheme();

 useEffect(()=>{
  if(!autoMatch)return;
  const controller=new AbortController();
  void joinSchool('join-matching',undefined,controller.signal).then(result=>{
   if(result.requiresCode&&!controller.signal.aborted){
    setMultiple(result.multiple===true);
    setMatching(false);
   }
  }).catch(error=>{
   if(!controller.signal.aborted){setError(error.message);setMatching(false);}
  });
  return ()=>controller.abort();
 },[autoMatch]);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(submitting||signingOut)return;
  const code=String(new FormData(event.currentTarget).get('code')??'').trim();
  setError('');
  setSubmitting(true);
  try{await joinSchool('join-code',code);}
  catch(error){setError((error as Error).message);setSubmitting(false);}
 }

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

 return <div className="account-home app-entry app-entry--signup account-join-page" data-theme={theme}>
  <header className="account-home-header">
   <Brand href="/"/>
   <div className="account-home-actions">
    <ThemeToggle theme={theme} onToggle={toggleTheme}/>
    <button type="button" className="button" onClick={signOut} disabled={signingOut||matching||submitting}>Sign out</button>
   </div>
  </header>
  <main className="account-signup-form-wrap">
   <section className="account-signup-form account-join" data-ui="mac" aria-labelledby="join-school-title">
    <div className="auth-form-heading"><h1 id="join-school-title">Join your school</h1></div>
    {matching?<p className="account-join-matching" role="status"><RainbowLoader size="inline"/>Finding your school invitation…</p>:<>
     <p className="account-join-intro account-join-code-copy">{multiple?'More than one school invited you. Use the code for the school you want to join.':'Enter the invitation code your school administrator shared with you.'}</p>
     <form onSubmit={submit} aria-busy={submitting}>
      <div className="account-signup-field">
       <label htmlFor="school-invitation-code">School invitation code</label>
       <div className="account-signup-input" data-invalid={!!error}>
        <Mail size={15} aria-hidden="true"/>
        <input id="school-invitation-code" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false}
         maxLength={80} defaultValue={invitationCode} onChange={()=>setError('')}
         placeholder="Enter your code" required disabled={submitting||signingOut}
         aria-invalid={!!error} aria-describedby={error?'join-school-error':'join-school-email'}/>
       </div>
       {error&&<p className="account-signup-error" id="join-school-error" role="alert">{error}</p>}
      </div>
      <button className="account-signup-submit" type="submit" disabled={submitting||signingOut}>
       {submitting?<><RainbowLoader size="inline"/>Joining school…</>:<>Join school<ArrowRight size={15} aria-hidden="true"/></>}
      </button>
     </form>
     <p className="account-join-code-copy" id="join-school-email">Your invitation must match <strong>{email}</strong>.</p>
    </>}
   </section>
  </main>
 </div>;
}
