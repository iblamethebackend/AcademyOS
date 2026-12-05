'use client';
import Link from 'next/link';
import {AnimatePresence,motion,useReducedMotion} from 'motion/react';
import {useEffect,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {googleAuthEnabled,liveSupabase} from '@/shared/lib/supabase/config';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {GoogleMark,SignInPage} from './sign-in';
import {useHydrated} from '@/shared/ui/mac-entry';
import {AccountSignupForm} from './account-signup-form';
import {SignupEmailVerification,SignupStage} from './signup-email-verification';
import {dashboardEase} from '@/shared/lib/motion';
import {readSignupVerification,saveSignupVerification,type SignupVerification} from '@/features/account/lib/signup-verification-client';
function AuthField({label,name,value,onChange,type='text',readOnly=false,suffix,placeholder,autoComplete,disabled=false,required=true}:{label:string;name?:string;value?:string;onChange?:(value:string)=>void;type?:string;readOnly?:boolean;suffix?:string;placeholder?:string;autoComplete?:string;disabled?:boolean;required?:boolean}){
 const [visible,setVisible]=useState(false);const password=type==='password';const id='auth-'+label.toLowerCase().replace(/[^a-z0-9]+/g,'-');
 return <div className="login-field"><label htmlFor={id}>{label}</label><div className="login-input"><Icon name={suffix?'school':type==='email'?'mail':password?'shield':'people'} size={18}/><input id={id} name={name} aria-label={label} type={password&&visible?'text':type} required={required} value={value} readOnly={readOnly} disabled={disabled} placeholder={placeholder} onChange={e=>onChange?.(e.target.value)} autoComplete={autoComplete||(password?'current-password':type==='email'?'email':'organization')}/>{suffix&&<span className="workspace-suffix">{suffix}</span>}{password&&<button type="button" className="password-visibility" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg></button>}</div></div>
}
export function LiveResetPasswordForm(){const router=useRouter();const hydrated=useHydrated();const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);async function submit(e:FormEvent){e.preventDefault();if(password.length<8||!/[a-z]/i.test(password)||!/[0-9]/.test(password)||password!==confirm){setError('Use matching passwords with 8+ characters, a letter and a number.');return}setError('');setBusy(true);try{const result=await browserSupabase().auth.updateUser({password});if(result.error){setError('Your reset session is invalid or expired. Request a new recovery email.');setBusy(false);return}await browserSupabase().auth.signOut();router.replace('/login');router.refresh()}catch{setError('We couldn’t reach the account service. Check your connection and try again.');setBusy(false)}}return <><div className="login-introduction"><h2>Choose a new password</h2><p>Use at least 8 characters with a letter and a number.</p></div><form className="login-form" method="post" onSubmit={submit}><AuthField label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword}/><AuthField label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm}/>{error&&<div className="login-form-error" role="alert"><Icon name="warning" size={18}/><p>{error}</p></div>}<button className="login-submit" disabled={busy||!hydrated}>{busy?'Updating password…':'Save new password'}</button><Link href="/login" className="login-retry">Back to sign in</Link></form><div className="login-card-footer"><Icon name="shield" size={14}/><span>Your school controls your account and access.</span></div></>}
export function LiveLoginForm({signUp=false,pendingSignupEmail=null,signupBlocked=false,inviteCode,inviteUnavailable=false,expiredSignupLink=false}:{
 signUp?:boolean;pendingSignupEmail?:string|null;signupBlocked?:boolean;inviteCode?:string;inviteUnavailable?:boolean;expiredSignupLink?:boolean;
}){
 const [recovery,setRecovery]=useState(false);
 const [pending,setPending]=useState<'form'|'google'|null>(null);
 const [error,setError]=useState(inviteUnavailable?'This invitation is unavailable. Ask your school for a new code.':'');
 const [message,setMessage]=useState('');
 const [verification,setVerification]=useState<SignupVerification|null>(
  pendingSignupEmail?{email:pendingSignupEmail,resendAt:0}:null,
 );
 const [signupDefaults,setSignupDefaults]=useState<SignupVerification|null>(null);
 const [linkExpired,setLinkExpired]=useState(expiredSignupLink);
 const reducedMotion=useReducedMotion();
 const blocked=signUp&&signupBlocked;

 useEffect(()=>{
  if(pendingSignupEmail)setVerification(readSignupVerification(pendingSignupEmail));
  else if(signUp)saveSignupVerification(null);
 },[pendingSignupEmail,signUp]);

 useEffect(()=>{
  const query=new URLSearchParams(location.search);
  if(query.get('reason')==='inactive')setMessage('You were signed out after three days of inactivity. Sign in to continue.');
  if(query.get('confirmation')==='expired')setMessage('This email link has expired. Sign in or request a new link.');
  if(query.get('google')==='failed')setError('Google sign-in couldn’t be completed. Try again or continue with email.');
  function restoreForm(event:PageTransitionEvent){if(event.persisted)setPending(null)}
  window.addEventListener('pageshow',restoreForm);
  return ()=>window.removeEventListener('pageshow',restoreForm);
 },[]);

 async function saveEnteredCode(code?:string){
  const value=code?.trim();
  if(!signUp||!value||value===inviteCode)return;
  const checked=await fetch('/api/account/invite',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:value}),
  });
  if(!checked.ok)throw new Error((await checked.json()).error||'Could not save your invite code.');
 }

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending||blocked)return;
  const fields=new FormData(event.currentTarget);
  const email=String(fields.get('email')??'');
  const password=String(fields.get('password')??'');
  setPending('form');setError('');setMessage('');
  try{
   if(!liveSupabase)throw new Error(recovery?'Password reset emails need a connected account service, which this local preview doesn’t have.':'This local preview can’t check passwords. Register a preview school to explore AcademyOS.');
   if(recovery){
    const {error}=await browserSupabase().auth.resetPasswordForEmail(email.trim(),{redirectTo:location.origin+'/auth/callback?next=/reset-password'});
    if(error)throw new Error('Could not request password reset instructions. Try again in a moment.');
    setMessage('If an account exists for this email, you’ll receive password reset instructions.');
    setPending(null);
    return;
   }
   await saveEnteredCode(String(fields.get('signupInviteCode')??''));
   const response=await fetch('/api/account/entry',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:signUp?'sign-up':'sign-in',email,password}),
   });
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'Unable to access your account.');
   if(signUp&&data.verification?.email){
    const details:SignupVerification={
     email:data.verification.email,
     resendAt:Date.parse(data.verification.resendAt)||0,
     sent:data.verification.sent,
    };
    setLinkExpired(false);
    setVerification(details);
    saveSignupVerification(details);
    setPending(null);
    return;
   }
   location.assign(data.destination==='/signup'?'/signup':'/dashboard');
  }catch(e){
   setError((e as Error).message);
   setPending(null);
  }
 }

 async function continueWithGoogle(code?:string){
  if(pending||blocked)return;
  if(!googleAuthEnabled){setError('Google sign-in is unavailable. Continue with email.');return}
  setPending('google');setError('');setMessage('');
  try{
   await saveEnteredCode(code);
   const prepare=await fetch('/api/account/entry',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'prepare-google',signup:signUp}),
   });
   if(!prepare.ok)throw new Error('Could not prepare Google sign-in.');
   const callback=new URL('/auth/callback?flow=google',location.origin);
   const {data,error}=await browserSupabase().auth.signInWithOAuth({
    provider:'google',
    options:{redirectTo:callback.href,queryParams:{prompt:'select_account'},skipBrowserRedirect:true},
   });
   if(error||!data.url)throw new Error('Google sign-in did not return a redirect.');
   location.assign(data.url);
  }catch(error){
   setError(error instanceof Error ? error.message : 'Could not open Google. Try again or continue with email.');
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
   onSignIn={submit}
  onGoogleSignIn={googleAuthEnabled?()=>continueWithGoogle():undefined}
  onResetPassword={()=>switchRecovery(true)}
  onBackToSignIn={()=>switchRecovery(false)}
 />;

 return <motion.div className="account-signup-stage" layout={!reducedMotion} transition={{layout:{duration:.26,ease:dashboardEase}}}>
  <AnimatePresence initial={false} mode="wait">
   {verification?<SignupStage key="verification" id="verification">
    <SignupEmailVerification verification={verification} expiredLink={linkExpired}
     onResent={(resendAt,sent)=>{
      const details={...verification,resendAt,sent:sent??verification.sent};
      setVerification(details);
      saveSignupVerification(details);
     }}
     onChangeEmail={()=>{
      setSignupDefaults(verification);
      saveSignupVerification(null);
      setLinkExpired(false);
      setVerification(null);
     }}/>
   </SignupStage>:<SignupStage key="signup" id="signup">
    <AccountSignupForm blocked={blocked} pending={pending} error={error}
     message={linkExpired?'That link has expired. Start again to request a new one.':message}
     initialEmail={signupDefaults?.email} inviteCode={inviteCode}
     onSubmit={submit} onGoogleSignUp={continueWithGoogle} googleIcon={<GoogleMark/>}/>
   </SignupStage>}
  </AnimatePresence>
 </motion.div>;
}


export function LiveJoinForm() {
 return (
  <section className="account-signup-form account-join" aria-labelledby="school-join-title">
   <h1 id="school-join-title">Join your school</h1>
   <p className="account-join-intro">Staff, students, and parents join AcademyOS through a school invitation.</p>
   <div className="account-join-invitation">
    <span className="account-join-icon"><Icon name="mail" size={20} aria-hidden="true"/></span>
    <div>
     <h2>Open your invitation email</h2>
     <p>Follow the link to verify your email and finish setting up your account. Need an invitation? Contact your school office.</p>
    </div>
   </div>
   <div className="account-join-actions">
    <Link href="/login" className="account-signup-submit">Sign in to your school <Icon name="arrow" size={17} aria-hidden="true"/></Link>
    <Link href="/register-school" className="account-signup-secondary"><Icon name="school" size={17} aria-hidden="true"/> Register your school</Link>
   </div>
  </section>
 );
}
