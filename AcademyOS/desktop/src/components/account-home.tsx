'use client';

import {useState,type FormEvent} from 'react';
import {ArrowRight,BookOpen,Building2,GraduationCap,Mail,Users} from 'lucide-react';
import {Brand} from './brand';
import {ThemeToggle,useTheme} from './theme-toggle';
import type {PendingSchoolInvite,WorkspaceOption} from '@/lib/account-routing';
import './account-signup.css';
import './account-signup-mac.css';
import './account-home.css';

const uses=[
 {label:'Student',icon:GraduationCap},
 {label:'Teacher',icon:BookOpen},
 {label:'Parent',icon:Users},
];

type Route={kind:'picker';options:WorkspaceOption[]}|{kind:'invitation';invites:readonly PendingSchoolInvite[];confirmedCode?:boolean}|{kind:'purpose'}|{kind:'pending-approval'};

async function post(path:string,body:object) {
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||'Try again in a moment.');
 return data;
}

export function AccountHome({route,invitationCode}:{route:Route;invitationCode?:string}){
 const [step,setStep]=useState<'start'|'school-invite'|'approval'>(invitationCode&&!(route.kind==='invitation'&&route.confirmedCode)?'school-invite':route.kind==='pending-approval'?'approval':'start');
 const [family,setFamily]=useState<{school:string;role:string;request:object}>();
 const [familyConsent,setFamilyConsent]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const {theme,toggleTheme}=useTheme();
 const invites=route.kind==='invitation'?route.invites:[];
 const title=family?'Join '+family.school+' as '+family.role+'?':step==='approval'?'Waiting for school approval':step==='school-invite'?'Join your school':
  route.kind==='picker'?'Choose your workspace':route.kind==='invitation'?
   (invites.length===1?'Join '+invites[0].school+' as '+invites[0].role+'?':'Choose a school invitation'):'How will you use AcademyOS?';

 async function run(task:()=>Promise<void>){
  if(busy)return;
  setBusy(true);setError('');
  try{await task()}catch(caught){setError(caught instanceof Error?caught.message:'Try again in a moment.')}
  finally{setBusy(false)}
 }

 async function accept(body:object){
  const result=await post('/api/invitations/accept',body);
  if(result.status==='confirm-family'){
   setFamily({school:result.school,role:result.role==='guardian'?'Parent / guardian':'Student',request:body});
   setFamilyConsent(false);
   return;
  }
  if(result.status==='pending-approval'){setFamily(undefined);setStep('approval');return}
  location.replace(result.destination??'/dashboard');
 }

 function submitCode(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const code=String(new FormData(event.currentTarget).get('code')??'').trim();
  void run(()=>accept({action:'join-code',code}));
 }

 function open(option:WorkspaceOption){
  void run(async()=>{
   if(option.kind==='family'){location.assign('/family');return}
   const result=await post('/api/account/roles',{workspaceId:option.workspaceId,role:option.role});
   location.assign(result.destination);
  });
 }

 return <div className="account-home app-entry app-entry--signup account-join-page" data-theme={theme}>
  <header className="account-home-header">
   <Brand href="/"/>
   <div className="account-home-actions">
    <ThemeToggle theme={theme} onToggle={toggleTheme}/>
    <button className="button" type="button" onClick={()=>void run(async()=>{await post('/api/account/entry',{action:'sign-out'});location.replace('/login')})} disabled={busy}>Sign out</button>
   </div>
  </header>
  <main className="account-signup-form-wrap">
   <section className="account-signup-form account-join" data-ui="mac" aria-labelledby="join-school-title">
    <div className="auth-form-heading"><h1 id="join-school-title">{title}</h1></div>
    {family?<form onSubmit={event=>{event.preventDefault();if(familyConsent)void run(()=>accept({...family.request,familyConsent:true}))}} aria-busy={busy}>
     <label className="family-check">
      <input type="checkbox" checked={familyConsent} disabled={busy} onChange={event=>setFamilyConsent(event.target.checked)}/>
      <span>I agree to use this portal for the student records my school has assigned to my account.</span>
     </label>
     <button className="account-signup-submit" type="submit" disabled={!familyConsent||busy}>Accept access</button>
     <button className="text-button account-join-help" type="button" disabled={busy} onClick={()=>{setFamily(undefined);setError('')}}>Back</button>
    </form>:step==='approval'?<>
     <p role="status">This code was issued to a different email. The school needs to check your request before you can join.</p>
     <button className="text-button" type="button" disabled={busy} onClick={()=>setStep('school-invite')}>Enter a different invite code</button>
    </>
    :step==='school-invite'?<>
     <p className="account-join-intro">Enter the code your school shared with you.</p>
     <form onSubmit={submitCode} aria-busy={busy}>
      <div className="account-signup-field">
       <label htmlFor="school-invitation-code">Enter invite code</label>
       <div className="account-signup-input">
        <Mail size={15} aria-hidden="true"/>
        <input id="school-invitation-code" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false}
         maxLength={36} defaultValue={invitationCode} required disabled={busy}/>
       </div>
      </div>
      <button className="account-signup-submit" type="submit" disabled={busy}>{busy?'Checking code…':'Continue'}<ArrowRight size={15} aria-hidden="true"/></button>
     </form>
     <details className="account-join-help"><summary>Ask your school</summary><p>Ask the school office for an invitation sent to the email you signed in with.</p></details>
     <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{
      if(invitationCode)await post('/api/account/invite',{code:''});
      setStep(route.kind==='pending-approval'?'approval':'start');
     })}>Back</button>
    </>:route.kind==='picker'?<ul className="account-choice-list">
     {route.options.map(option=><li key={option.workspaceId+option.role}><button type="button" disabled={busy} onClick={()=>open(option)}>
      <Building2 size={18} aria-hidden="true"/><span><strong>{option.school}</strong><small>{option.role}</small></span><ArrowRight size={16} aria-hidden="true"/>
     </button></li>)}
    </ul>:route.kind==='invitation'?<>
     <p className="account-join-intro">Your school invited the email address you verified. Joining connects your account to the access it assigned.</p>
     <ul className="account-choice-list">
      {invites.map(invite=><li key={invite.id}><button type="button" disabled={busy} onClick={()=>void run(()=>accept(route.confirmedCode?{action:'join-code',code:invitationCode}:{action:'accept-matching',invitation:invite.id}))}>
       <Mail size={18} aria-hidden="true"/><span><strong>{invites.length===1?'Accept invitation':invite.school}</strong>{invites.length>1&&<small>{invite.role}</small>}</span><ArrowRight size={16} aria-hidden="true"/>
      </button></li>)}
     </ul>
    </>:<ul className="account-choice-list">
     {uses.map(({label,icon:Icon})=><li key={label}><button type="button" disabled={busy} onClick={()=>{setError('');setStep('school-invite')}}>
      <Icon size={18} aria-hidden="true"/><span>{label}</span><ArrowRight size={16} aria-hidden="true"/>
     </button></li>)}
     <li><a href="/register-school"><Building2 size={18} aria-hidden="true"/><span>I’m setting up a school</span><ArrowRight size={16} aria-hidden="true"/></a></li>
    </ul>}
    {!family&&step==='start'&&route.kind!=='purpose'&&<button className="text-button account-join-help" type="button" disabled={busy} onClick={()=>setStep('school-invite')}>Enter a different invite code</button>}
    {error&&<p className="account-signup-error" role="alert">{error}</p>}
   </section>
  </main>
 </div>;
}
