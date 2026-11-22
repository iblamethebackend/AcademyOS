'use client';
import {RainbowLoader} from './ui/rainbow-loader';
import Link from 'next/link';
import {validSchoolAddress} from '@/lib/school-timezones';
import {SchoolBoardField} from './school-board-field';
import {PhoneNumberField} from './phone-number-field';
import {validContactNumber} from '@/lib/phone-input';
import {liveSupabase} from '@/lib/supabase/config';
import {browserSupabase} from '@/lib/supabase/browser';
import {createCloudWorkspace} from '@/lib/supabase/workspace';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {DashIcon as Icon} from './dashboard-icons';
import {createSchoolPreview,schoolSlugTaken,type Registration} from '@/lib/school-registration';
import {slugValid} from '@/lib/model';
import {startDemoSession} from '@/lib/demo-auth';
const empty:Registration={ownerName:'',email:'',name:'',slug:'',board:'CBSE',city:'',phone:'',address:''};
function PasswordVisibilityButton({visible,onClick,controls,label}:{visible:boolean;onClick:()=>void;controls:string;label:string}){
 return <button type="button" className="password-visibility" aria-label={`${visible?'Hide':'Show'} ${label}`} aria-pressed={visible} aria-controls={controls} onClick={onClick}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="m3 3 18 18"/>}</svg></button>;
}
export function SchoolRegistrationForm(){
 const [accountCheck,setAccountCheck]=useState<'checking'|'ready'|'error'>(liveSupabase?'checking':'ready'),[checkError,setCheckError]=useState(''),[checkAttempt,setCheckAttempt]=useState(0);
 const [resume,setResume]=useState(false);
 const router=useRouter();const [step,setStep]=useState(0),[data,setData]=useState<Registration>(empty),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[visible,setVisible]=useState(false),[confirmVisible,setConfirmVisible]=useState(false),[code,setCode]=useState(''),[sentAt,setSentAt]=useState(0),[errors,setErrors]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');const heading=useRef<HTMLHeadingElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
 useEffect(()=>{
  if(!liveSupabase)return;
  let active=true;const controller=new AbortController();setAccountCheck('checking');setCheckError('');
  const timeout=setTimeout(()=>{controller.abort();if(active){setCheckError('We could not check your school connection. Please try again.');setAccountCheck('error')}},15000);
  async function check(){
   try{
    if(new URLSearchParams(location.search).get('confirmation')==='expired'){
     setResume(true);setAccountCheck('ready');return
    }
    const {data:identity,error}=await browserSupabase().auth.getUser();
    if(!active||controller.signal.aborted)return;
    if(error&&error.name!=='AuthSessionMissingError')throw error;
    if(!identity.user?.email_confirmed_at){
     setAccountCheck('ready');return
    }
    const user=identity.user;
    setData(previous=>({...previous,email:user.email||'',ownerName:String(user.user_metadata.full_name||'')}));
    const response=await fetch('/api/workspace',{cache:'no-store',signal:controller.signal});
    const result=await response.json();
    if(!active||controller.signal.aborted)return;
    if(response.ok&&result.workspace?.id){router.replace('/workspace');return}
    if(response.status===404&&result.code==='NO_WORKSPACE'){setResume(false);setStep(2);setAccountCheck('ready');return}
    throw new Error(result.error||'Unable to check your existing school workspace.');
   }catch(error){if(active&&!controller.signal.aborted){setCheckError((error as Error).message);setAccountCheck('error')}}
   finally{clearTimeout(timeout)}
  }
  void check();
  return()=>{active=false;clearTimeout(timeout);controller.abort()};
 },[router,checkAttempt]);
 useEffect(()=>{
  if(!liveSupabase||step!==1)return;
  // A confirmation email normally opens another tab. Resume only for the pending owner.
  const email=data.email.trim().toLowerCase();
  const {data:{subscription}}=browserSupabase().auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_IN'&&session?.user.email_confirmed_at&&session.user.email?.toLowerCase()===email){
    setCheckAttempt(attempt=>attempt+1);
   }
  });
  return ()=>subscription.unsubscribe();
 },[step,data.email]);
 async function resendConfirmation(){
  if(busy||!data.email.trim())return;
  setBusy(true);setErrors({});setNotice('');
  try{
   const {error}=await browserSupabase().auth.resend({
    type:'signup',email:data.email.trim(),
    options:{emailRedirectTo:location.origin+'/auth/callback'},
   });
   if(error)throw error;
   setNotice('If verification is still pending, check your inbox and spam for the latest email. Already verified? Sign in to continue.');
  }catch(error){setErrors({form:(error as Error).message})}finally{setBusy(false)}
 }
 async function resumeOwner(event:FormEvent){
  event.preventDefault();
  if(busy)return;
  setBusy(true);setErrors({});
  try{
   const {data:identity,error}=await browserSupabase().auth.signInWithPassword({email:data.email.trim(),password});
   if(error||!identity.user?.email_confirmed_at)throw new Error('Check your email address and password, and use your latest confirmation email.');
   window.history.replaceState(window.history.state,'',location.pathname);setPassword('');setCheckAttempt(attempt=>attempt+1);
  }catch(error){setErrors({form:(error as Error).message})}finally{setBusy(false)}
 }
 function move(next:number){setStep(next);setErrors({});setNotice('');setTimeout(()=>heading.current?.focus(),0)}
 function change(key:keyof Registration,value:string){setData(s=>({...s,[key]:value}));setErrors(s=>({...s,[key]:''}))}
 function invalid(next:Record<string,string>){setErrors(next);const first=Object.keys(next)[0];if(first)document.getElementById('register-'+first)?.focus();return !!first}
 async function next(e:FormEvent){e.preventDefault();if(busy)return;
  if(step===0){const err:Record<string,string>={};if(data.ownerName.trim().length<2)err.ownerName='Enter your full name.';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))err.email='Enter a valid work email.';if(password.length<8||!/[a-z]/i.test(password)||!/[0-9]/.test(password))err.password='Use 8+ characters with a letter and a number.';if(password!==confirm||!confirm)err.confirm='Passwords must match.';if(invalid(err))return;if(liveSupabase){
   setBusy(true);
   try{
    const client=browserSupabase();
    const email=data.email.trim();
    const existing=await client.auth.signInWithPassword({email,password});
    if(existing.data.session){
     setPassword('');setConfirm('');setCheckAttempt(attempt=>attempt+1);return;
    }
    if(existing.error?.code==='email_not_confirmed'){
     setPassword('');setConfirm('');move(1);
     setNotice('Check your inbox and spam for the verification email, or request a fresh one below.');
     return;
    }
    if(existing.error?.code!=='invalid_credentials')throw existing.error??new Error('Could not check your account. Please try again.');
    const result=await client.auth.signUp({email,password,options:{data:{full_name:data.ownerName.trim()},emailRedirectTo:location.origin+'/auth/callback'}});
    if(result.error)throw result.error;
    setPassword('');setConfirm('');
    if(result.data.session)setCheckAttempt(attempt=>attempt+1);
    else move(1);
   }catch(error){setErrors({form:(error as Error).message})}finally{setBusy(false)}
   return;
  }setSentAt(Date.now());setCode('');move(1)}
  else if(step===1){if(liveSupabase){if(!code.trim()){invalid({code:'Open the confirmation link in your email, or enter a code if the email includes one.'});return}setBusy(true);try{const result=await browserSupabase().auth.verifyOtp({email:data.email.trim(),token:code,type:'signup'});if(result.error)throw new Error('The code is invalid or expired. Use the latest confirmation email.');move(2)}catch(e){setErrors({code:(e as Error).message})}finally{setBusy(false)}return}if(Date.now()-sentAt>300000){invalid({code:'The preview code expired. Request a new code.'});return}if(code!=='246810'){invalid({code:'Enter the six-digit preview code shown below.'});return}move(2)}
  else if(step===2){const err:Record<string,string>={};if(data.board.trim().length<2)err.board='Enter your board or curriculum.';if(data.name.trim().length<3)err.name='Enter your school name.';if(data.city.trim().length<2)err.city='Enter your campus city.';if(!validSchoolAddress(data.address))err.address='Enter your school address (5?500 characters).';if(!validContactNumber(data.phone.trim()))err.phone='Enter a valid school contact number.';if(!slugValid(data.slug))err.slug='Use 3–40 lowercase letters, numbers or hyphens.';else if(!liveSupabase&&schoolSlugTaken(data.slug))err.slug='This workspace address is already used. Choose another.';if(invalid(err))return;move(3)}
  else{setBusy(true);if(liveSupabase){try{await createCloudWorkspace(data);router.replace('/workspace');router.refresh()}catch(e){setErrors({form:(e as Error).message})}finally{setBusy(false)}return}timer.current=setTimeout(()=>{try{const owner=createSchoolPreview(Object.fromEntries(Object.entries(data).map(([key,value])=>[key,value.trim()])) as Registration);startDemoSession(false,owner);setPassword('');setConfirm('');router.replace('/workspace')}catch(e){setErrors({form:(e as Error).message});setBusy(false)}},350)}
 }
 function input(key:keyof Registration,label:string,type='text',placeholder=''){return <div className="login-field"><label htmlFor={'register-'+key}>{label}</label><div className={'login-input '+(errors[key]?'invalid':'')}><input id={'register-'+key} name={key} type={type} value={data[key]} maxLength={key==='email'?254:80} autoComplete={key==='ownerName'?'name':key==='email'?'email':key==='phone'?'tel':key==='city'?'address-level2':'off'} placeholder={placeholder} disabled={busy} onChange={e=>change(key,e.target.value)} aria-invalid={!!errors[key]} aria-describedby={errors[key]?'error-'+key:undefined}/>{key==='slug'&&<span className="workspace-suffix">.academyos.app</span>}</div>{errors[key]&&<span className="login-field-error" id={'error-'+key}>{errors[key]}</span>}</div>}
 if(accountCheck!=='ready')return <div className="register-account-check"><span className="register-account-check-icon" aria-hidden="true"><Icon name="school" size={26}/></span><div className="login-eyebrow">YOUR SCHOOL WORKSPACE</div><h2>{accountCheck==='checking'?'Finding your school.':'Reconnect to your school.'}</h2><p role={accountCheck==='error'?'alert':'status'}>{accountCheck==='checking'?'Checking your account and existing school workspace...':checkError}</p>{accountCheck==='checking'?<RainbowLoader size="section"/>:<button className="login-submit" onClick={()=>setCheckAttempt(attempt=>attempt+1)}>Try again<Icon name="arrow" size={17}/></button>}<Link href="/login">Back to sign in</Link></div>;
 if(resume)return <div className="register-content">
  <div className="login-introduction"><div className="login-eyebrow">REGISTER YOUR SCHOOL</div><h2>Continue your registration</h2><p>This browser could not complete the confirmation link. If you already verified your email, enter your owner credentials to continue to school details.</p></div>
  <form className="login-form register-form" onSubmit={resumeOwner}>
   {input('email','Owner email address','email')}
   <div className="login-field"><label htmlFor="resume-password">Password</label><div className="login-input"><input id="resume-password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></div></div>
   {errors.form&&<p role="alert">{errors.form}</p>}
   <button type="submit" className="login-submit" disabled={busy}>Continue registration</button>
   <button type="button" className="login-retry" disabled={busy||!data.email.trim()} onClick={resendConfirmation}>Request a fresh confirmation email</button>
   <span role="status">{notice}</span>
  </form>
 </div>;
 const titles=['Create your owner account.','A quick email check.','Give your school a home.','Your next chapter is ready.'];
 return <div className={'register-content register-step-'+step}><div className="register-progress" aria-label="School registration progress">{['Owner','Verify','School','Review'].map((s,i)=><span key={s} className={i===step?'active':i<step?'complete':''} aria-current={i===step?'step':undefined}><i>{i<step?<Icon name="check" size={10}/>:i+1}</i>{s}</span>)}</div><div className="login-introduction"><div className="login-eyebrow">REGISTER YOUR SCHOOL · STEP {step+1} OF 4</div><h2 ref={heading} tabIndex={-1}>{titles[step]}</h2><p>{step===0?<>Already have an account? <Link href="/login">Sign in</Link></>:step===1?'Confirm your owner email before creating a workspace.':step===2&&liveSupabase?<>Your email is already verified. Continue setting up your school below.</>:step===2?'The essentials today. We’ll guide you through the rest.':'Review your details, then make the workspace your own.'}</p></div>
 <form className="login-form register-form" onSubmit={next} noValidate aria-busy={busy}>
 {step===0&&<><div className="register-field-grid">{input('ownerName','Your full name','text','e.g. Ananya Sharma')}{input('email','Work email address','email','you@school.com')}</div><div className="login-field"><label htmlFor="register-password">Create password</label><div className={'login-input '+(errors.password?'invalid':'')}><input id="register-password" type={visible?'text':'password'} autoComplete="new-password" value={password} maxLength={128} placeholder="At least 8 characters, a letter and a number" onChange={e=>{setPassword(e.target.value);setErrors({...errors,password:''})}} aria-invalid={!!errors.password} aria-describedby={errors.password?'error-password':undefined}/><PasswordVisibilityButton visible={visible} onClick={()=>setVisible(!visible)} controls="register-password" label="password"/></div>{errors.password&&<span id="error-password" className="login-field-error">{errors.password}</span>}</div><div className="login-field"><label htmlFor="register-confirm">Confirm password</label><div className={'login-input '+(errors.confirm?'invalid':'')}><input id="register-confirm" type={confirmVisible?'text':'password'} autoComplete="new-password" value={confirm} maxLength={128} placeholder="Enter your password again" onChange={e=>{setConfirm(e.target.value);setErrors({...errors,confirm:''})}} aria-invalid={!!errors.confirm} aria-describedby={errors.confirm?'error-confirm':undefined}/><PasswordVisibilityButton visible={confirmVisible} onClick={()=>setConfirmVisible(!confirmVisible)} controls="register-confirm" label="confirm password"/></div>{errors.confirm&&<span id="error-confirm" className="login-field-error">{errors.confirm}</span>}</div><p className="register-note">{liveSupabase?'For school owners and authorised administrators. We will verify your email next.':<>School owner / authorised administrator · UI preview<br/>Passwords are not saved or sent.</>}</p></>}
 {step===1&&<><div className="register-email-summary"><Icon name="mail" size={25}/><div><strong>{data.email.trim()}</strong><small>Owner email · {liveSupabase?'Email verification':'Verification preview'}</small></div><button type="button" onClick={()=>move(0)}>Change</button></div><div className="login-field"><label htmlFor="register-code">{liveSupabase?'Confirmation code (if included in your email)':'Six-digit verification code'}</label><div className={'login-input register-code '+(errors.code?'invalid':'')}><input id="register-code" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={liveSupabase?10:6} placeholder="Enter email code" onChange={e=>{setCode(e.target.value.replace(/\D/g,''));setErrors({})}} aria-invalid={!!errors.code} aria-describedby={errors.code?'error-code':'register-code-help'}/></div>{errors.code&&<span id="error-code" className="login-field-error">{errors.code}</span>}</div>{liveSupabase?<><div className="register-code-preview" id="register-code-help"><span>CHECK YOUR EMAIL</span><small>Open the latest confirmation link in the browser where you started registration. If the email includes a code, you can enter it above.</small><small>Check your spam folder if you cannot find the email. Already verified? Sign in to continue.</small></div><button type="button" className="login-retry" disabled={busy} onClick={resendConfirmation}>Resend confirmation email</button><Link className="login-retry" href="/login?next=/register-school">Sign in to continue</Link></>:<><div className="register-code-preview" id="register-code-help"><span>DEMO CODE <strong>246810</strong></span><button type="button" onClick={()=>{setCode('246810');setErrors({})}}>Use preview code</button><small>No email was sent. Code expires after 5 minutes.</small></div><button type="button" className="login-retry" onClick={()=>{setSentAt(Date.now());setCode('');setErrors({});setNotice('A fresh preview code is ready. No email was sent.')}}>Request a new preview code</button></>}</>}
 {step===2&&<><div className="register-field-grid">{input('name','School name','text','e.g. Riverdale Public School')}{<PhoneNumberField value={data.phone} onChange={value=>change('phone',value)} error={errors.phone} disabled={busy}/>}</div><div className="register-field-grid"><SchoolBoardField value={data.board} onChange={value=>change('board',value)} error={errors.board} disabled={busy}/>{input('city','Main campus city','text','e.g. Bengaluru')}</div><div className="login-field"><label htmlFor="register-address">School address</label><div className={'login-input '+(errors.address?'invalid':'')}><textarea id="register-address" name="address" autoComplete="street-address" required rows={2} minLength={5} maxLength={500} placeholder="Street, area, state / region, postal code and country" value={data.address} disabled={busy} onChange={e=>change('address',e.target.value)} aria-invalid={!!errors.address} aria-describedby={errors.address?'error-address':undefined}/></div>{errors.address&&<span id="error-address" className="login-field-error">{errors.address}</span>}</div>{input('slug','Workspace address','text','riverdale-school')}<p className="register-note">{liveSupabase?'Your unique school workspace address. Share its code with your school community.':"Your school’s local preview address. No domain is registered."}</p></>}
 {step===3&&<><div className="register-review"><div><span><Icon name="people" size={19}/><strong>School owner</strong></span>{!liveSupabase&&<button type="button" onClick={()=>move(0)}>Edit</button>}<p>{data.ownerName}<small>{data.email} · {liveSupabase?'Email verified':'Reviewed in demo'}</small></p></div><div><span><Icon name="school" size={19}/><strong>{data.name}</strong></span><button type="button" onClick={()=>move(2)}>Edit</button><p>{data.board} · {data.city}<small>{data.phone}</small></p></div><div><span><Icon name="globe" size={19}/><strong>School address</strong></span><button type="button" onClick={()=>move(2)}>Edit</button><p>{data.address}</p></div><div><span><Icon name="globe" size={19}/><strong>Workspace address</strong></span><p>{data.slug}.academyos.app</p></div></div><div className="register-next"><Icon name="spark" size={20}/><p>Next: campuses, academic year, your team and branding. Your new workspace begins with you as the school owner.</p></div><p className="register-note">{liveSupabase?'Your workspace will be linked to your verified school owner account.':'Browser-local preview. No real school accounts are created.'}</p></>}
 {errors.form&&<div className="login-form-error" role="alert"><Icon name="warning" size={18}/><p>{errors.form}</p></div>}<button className="login-submit" disabled={busy}>{busy?<><RainbowLoader size="inline"/>{step===3?'Creating your workspace...':'Please wait...'}</>:<>{(liveSupabase?['Create owner account','Confirm email code','Review school details','Create school workspace']:['Continue to email preview','Verify preview code','Review school details','Create school workspace'])[step]}<Icon name="arrow" size={18}/></>}</button>
 {step>0&&(!liveSupabase||step!==2)&&<button type="button" className="login-retry" disabled={busy} onClick={()=>move(step-1)}>Back to {['','owner details',liveSupabase?'email verification':'email preview','school details'][step]}</button>}
 {step===0&&<Link href="/signup/join" className="register-join">Have a school invitation? <strong>Join your school <Icon name="arrow" size={13}/></strong></Link>}
 <span className="login-status" role="status">{notice}</span></form></div>
}
