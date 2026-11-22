'use client';
import Link from 'next/link';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {useEffect,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {browserSupabase} from '@/lib/supabase/browser';
import {googleAuthEnabled,liveSupabase} from '@/lib/supabase/config';
import {DashIcon as Icon} from './dashboard-icons';
import {RainbowLoader} from './ui/rainbow-loader';
import {GoogleMark,SignInPage} from './ui/sign-in';
function AuthField({label,name,value,onChange,type='text',readOnly=false,suffix,placeholder,autoComplete,disabled=false,required=true}:{label:string;name?:string;value?:string;onChange?:(value:string)=>void;type?:string;readOnly?:boolean;suffix?:string;placeholder?:string;autoComplete?:string;disabled?:boolean;required?:boolean}){
 const [visible,setVisible]=useState(false);const password=type==='password';const id='auth-'+label.toLowerCase().replace(/[^a-z0-9]+/g,'-');
 return <div className="login-field"><label htmlFor={id}>{label}</label><div className="login-input"><Icon name={suffix?'school':type==='email'?'mail':password?'shield':'people'} size={18}/><input id={id} name={name} aria-label={label} type={password&&visible?'text':type} required={required} value={value} readOnly={readOnly} disabled={disabled} placeholder={placeholder} onChange={e=>onChange?.(e.target.value)} autoComplete={autoComplete||(password?'current-password':type==='email'?'email':'organization')}/>{suffix&&<span className="workspace-suffix">{suffix}</span>}{password&&<button type="button" className="password-visibility" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg></button>}</div></div>
}
export function LiveResetPasswordForm(){const router=useRouter();const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);async function submit(e:FormEvent){e.preventDefault();if(password.length<8||!/[a-z]/i.test(password)||!/[0-9]/.test(password)||password!==confirm){setError('Use matching passwords with 8+ characters, a letter and a number.');return}setBusy(true);const result=await browserSupabase().auth.updateUser({password});setBusy(false);if(result.error){setError('Your reset session is invalid or expired. Request a new recovery email.');return}await browserSupabase().auth.signOut();router.replace('/login');router.refresh()}return <><div className="login-introduction"><h2>A fresh start.</h2><p>Choose a new password for your school account.</p></div><form className="login-form" onSubmit={submit}><AuthField label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword}/><AuthField label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm}/>{error&&<div className="login-form-error" role="alert"><Icon name="warning" size={18}/><p>{error}</p></div>}<button className="login-submit" disabled={busy}>{busy?'Updating password…':'Save new password'}</button><Link href="/login" className="login-retry">Back to sign in</Link></form><div className="login-card-footer"><Icon name="shield" size={14}/><span>Your school controls your account and access.</span></div></>}
export function LiveLoginForm({signUp=false}:{signUp?:boolean}){
 const [recovery,setRecovery]=useState(false);
 const [pending,setPending]=useState<'form'|'google'|null>(null);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const blocked=signUp&&!accountSignupsEnabled;

 useEffect(()=>{
  const query=new URLSearchParams(location.search);
  if(query.get('reason')==='inactive')setMessage('You were signed out after three days of inactivity. Sign in to continue.');
  if(query.get('confirmation')==='expired')setMessage('This email link has expired. Sign in or request a new link.');
  if(query.get('google')==='failed')setError('Google sign-in couldn’t be completed. Try again or continue with email.');
  function restoreForm(event:PageTransitionEvent){if(event.persisted)setPending(null)}
  window.addEventListener('pageshow',restoreForm);
  return ()=>window.removeEventListener('pageshow',restoreForm);
 },[]);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending||blocked)return;
  const fields=new FormData(event.currentTarget);
  const email=String(fields.get('email')??'');
  const password=String(fields.get('password')??'');
  setPending('form');setError('');setMessage('');
  try{
   if(!liveSupabase)throw new Error('Connect a Supabase project to use account access.');
   if(recovery){
    const {error}=await browserSupabase().auth.resetPasswordForEmail(email.trim(),{redirectTo:location.origin+'/auth/callback?next=/reset-password'});
    if(error)throw new Error('Could not request password reset instructions. Try again in a moment.');
    setMessage('If an account exists for this email, you’ll receive password reset instructions.');
    setPending(null);
    return;
   }
   const response=await fetch('/api/account/entry',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:signUp?'sign-up':'sign-in',email,password}),
   });
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'Unable to access your account.');
   location.assign('/dashboard');
  }catch(e){
   setError((e as Error).message);
   setPending(null);
  }
 }

 async function continueWithGoogle(){
  if(pending||blocked)return;
  if(!googleAuthEnabled){setError('Google sign-in is unavailable. Continue with email.');return}
  setPending('google');setError('');setMessage('');
  try{
   const callback=new URL('/auth/callback?flow=google',location.origin);
   const {data,error}=await browserSupabase().auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo:callback.href,queryParams:{prompt:'select_account'},skipBrowserRedirect:true},
   });
   if(error||!data.url)throw new Error('Google sign-in did not return a redirect.');
   location.assign(data.url);
  }catch{
   setError('Could not open Google. Try again or continue with email.');
  }finally{
   setPending(null);
  }
 }

 function switchRecovery(active:boolean){
  if(pending)return;
  setRecovery(active);setError('');setMessage('');
 }

 if(!signUp)return <SignInPage
  recovery={recovery}
  pending={pending}
  error={error}
  message={message}
  localPreview={!liveSupabase}
  createAccountHref="/signup"
  onSignIn={submit}
  onGoogleSignIn={continueWithGoogle}
  onResetPassword={()=>switchRecovery(true)}
  onBackToSignIn={()=>switchRecovery(false)}
 />;

 return <>
  <div className="login-introduction">
   <h2>Create your AcademyOS account</h2>
   {blocked&&<p>New account signups are temporarily paused.</p>}
  </div>
  <form className="login-form" onSubmit={submit} aria-busy={!!pending}>
   <AuthField label="Email address" name="email" type="email" autoComplete="username" placeholder="you@example.com" disabled={!!pending||blocked}/>
   <AuthField label="Password" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" disabled={!!pending||blocked}/>
   <p className="login-demo-copy">Use at least 8 characters, including a letter and a number.</p>
   {error&&<div className="login-form-error" role="alert"><Icon name="warning" size={18}/><p>{error}</p></div>}
   {message&&<p className="info-note" role="status">{message}</p>}
   <button type="submit" className="login-submit" disabled={!!pending||blocked}>
    {pending==='form'?<><RainbowLoader size="inline"/>Creating account…</>:<><span className="login-submit-label">Sign up</span><Icon name="arrow" size={18}/></>}
   </button>
   <div className="login-divider" aria-hidden="true"><span/>OR<span/></div>
   <button type="button" className="google-sign-in" onClick={continueWithGoogle} disabled={!!pending||blocked}>
    {pending==='google'?<><RainbowLoader size="inline"/>Opening Google…</>:<><GoogleMark/>Sign up with Google</>}
   </button>
   <p className="login-demo-copy">Already have an account? <Link href="/login">Sign in</Link></p>
  </form>
 </>;
}


export function LiveJoinForm(){return <div className="signup-content signup-invite"><div className="signup-progress" aria-label="Sign-up steps"><span className="active"><i>1</i>School invitation</span><span className="signup-progress-line"/><span><i>2</i>Your account</span></div><div className="login-introduction"><div className="login-eyebrow">FIND YOUR PLACE AT SCHOOL</div><h2>Create your account.</h2><p>Already part of AcademyOS? <Link href="/login">Sign in</Link></p></div><div className="login-form signup-invite-form"><div className="signup-welcome"><span><Icon name="people" size={29}/></span><h3>A place for everyone.</h3><p>Parents, students, and staff join through their school. Your school assigns the right access to your account.</p></div><div className="signup-invitation-summary"><span><Icon name="mail" size={22}/></span><div><strong>Your invitation starts at school.</strong><small>Contact your school office for account details.</small></div></div><p className="signup-note">Open the invitation email from your school to verify your email and set your password. Already joined? Sign in below.</p><Link href="/login" className="login-submit">Sign in to your school <Icon name="arrow" size={18}/></Link><div className="login-divider"><span/>BRING YOUR SCHOOL TOGETHER<span/></div><Link href="/register-school" className="demo-fill-button"><Icon name="school" size={18}/><span>Register your school</span><Icon name="arrow" size={16}/></Link></div><div className="login-card-footer"><Icon name="shield" size={14}/><span>Your school manages invitations and account access.</span></div></div>}
