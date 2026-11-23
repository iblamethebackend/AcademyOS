'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {AnimatePresence,motion,usePresence,usePresenceData,useReducedMotion} from 'motion/react';
import {ArrowLeft,ArrowRight,Check,CheckCircle2,CircleAlert,Eye,EyeOff,Globe,LoaderCircle,MapPin,School,UserRound} from 'lucide-react';
import {SchoolBoardField} from './school-board-field';
import {PhoneNumberField} from './phone-number-field';
import {RainbowLoader} from './ui/rainbow-loader';
import {liveSupabase} from '@/lib/supabase/config';
import {browserSupabase} from '@/lib/supabase/browser';
import {createCloudWorkspace} from '@/lib/supabase/workspace';
import {createSchoolPreview,schoolRegistrationErrors,schoolSlugTaken,type Registration} from '@/lib/school-registration';
import {startDemoSession} from '@/lib/demo-auth';
import {dashboardDuration,dashboardTransition} from '@/lib/motion';
import './school-registration-mac.css';

const empty:Registration={ownerName:'',email:'',name:'',slug:'',board:'CBSE',city:'',phone:'',address:''};
const steps=['Owner','Verify','School','Review'];
const titles=['Create your owner account.','A quick email check.','Give your school a home.','Your next chapter is ready.'];
const actions=['Continue to email preview','Verify preview code','Review school details','Create school workspace'];
const backLabels=['','owner details','email preview','school details'];

function RegistrationProgress({step,onSchool}: {step:number;onSchool:()=>void}){
 const summary=`Step ${step+1} of 4 · ${steps[step]}`;
 return <div className="registration-progress">
  <ol aria-label="School registration progress">
   {steps.map((label,index)=><li key={label} data-reached={index<=step} data-complete={index<step}
    aria-current={index===step?'step':undefined}>
    <span className="registration-node" aria-hidden="true">{index<step?<Check size={12} strokeWidth={2.4}/>:index+1}</span>
    <span className="registration-step-label">
     {step===3&&index===2?<button type="button" onClick={onSchool}>School</button>:label}
     {index<step&&<span className="sr-only"> completed</span>}
    </span>
   </li>)}
  </ol>
  <p className="registration-progress-mobile" aria-hidden="true">{summary}</p>
  <span className="sr-only" role="status">Step {step+1} of 4: {steps[step]}</span>
 </div>;
}

function FieldError({id,message}:{id:string;message?:string}){
 return message?<p id={id} className="account-signup-error registration-field-error"><CircleAlert size={14} aria-hidden="true"/>{message}</p>:null;
}

function PasswordField({name,label,value,placeholder,error,onChange}:{
 name:string;label:string;value:string;placeholder:string;error?:string;onChange:(value:string)=>void;
}){
 const [visible,setVisible]=useState(false);
 const id='register-'+name;
 return <div className="account-signup-field registration-field">
  <label htmlFor={id}>{label}</label>
  <div className="account-signup-input registration-password" data-invalid={!!error}>
   <input id={id} type={visible?'text':'password'} autoComplete="new-password" value={value} maxLength={128}
    placeholder={placeholder} onChange={event=>onChange(event.target.value)} aria-invalid={!!error} aria-describedby={error?'error-'+name:undefined}/>
   <button type="button" className="account-signup-eye" onClick={()=>setVisible(!visible)} aria-pressed={visible}
    aria-controls={id} aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()}>
    {visible?<EyeOff size={16} aria-hidden="true"/>:<Eye size={16} aria-hidden="true"/>}
   </button>
  </div>
  <FieldError id={'error-'+name} message={error}/>
 </div>;
}

function ReviewGroup({title,icon,edit,label,children}:{
 title:string;icon:ReactNode;edit?:()=>void;label?:string;children:ReactNode;
}){
 return <section className="registration-review-group">
  <header>
   <h2>{icon}{title}</h2>
   {edit&&<button className="registration-edit" type="button" onClick={edit} aria-label={label}>Edit</button>}
  </header>
  <dl>{children}</dl>
 </section>;
}

function ReviewRow({label,children}:{label:ReactNode;children:ReactNode}){
 return <div><dt>{label}</dt><dd>{children||<span className="registration-empty-value">—</span>}</dd></div>;
}

function RegistrationStage({children,animate}: {children:ReactNode;animate:boolean}){
 const [isPresent,safeToRemove]=usePresence();
 const direction=usePresenceData();
 useEffect(()=>{
  if(isPresent||!safeToRemove)return;
  const timer=setTimeout(safeToRemove,dashboardDuration.base);
  return()=>clearTimeout(timer);
 },[isPresent,safeToRemove]);
 return <div className="registration-stage" data-enter={animate} data-exit={!isPresent}
  data-back={direction===-1} inert={!isPresent}>{children}</div>;
}

export function SchoolRegistrationForm(){
 const router=useRouter();
 const reduced=useReducedMotion();
 const [accountCheck,setAccountCheck]=useState<'checking'|'ready'|'error'>(liveSupabase?'checking':'ready');
 const [checkError,setCheckError]=useState('');
 const [checkAttempt,setCheckAttempt]=useState(0);
 const [step,setStep]=useState(liveSupabase?2:0);
 const [direction,setDirection]=useState(0);
 const [data,setData]=useState<Registration>(empty);
 const [password,setPassword]=useState('');
 const [confirm,setConfirm]=useState('');
 const [code,setCode]=useState('');
 const [sentAt,setSentAt]=useState(0);
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const focusTarget=useRef<string|null>(null);
 const address=useRef<HTMLTextAreaElement>(null);
 const submitting=useRef(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);

 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 useEffect(()=>{
  if(!liveSupabase)return;
  let active=true;
  const controller=new AbortController();
  setAccountCheck('checking');
  setCheckError('');
  const timeout=setTimeout(()=>{
   controller.abort();
   if(active){
    setCheckError('We could not check your school connection. Please try again.');
    setAccountCheck('error');
   }
  },15000);
  async function check(){
   try{
    const {data:identity,error}=await browserSupabase().auth.getUser();
    if(!active||controller.signal.aborted)return;
    if(error&&error.name!=='AuthSessionMissingError')throw error;
    if(!identity.user?.email_confirmed_at){router.replace('/signup');return;}
    const user=identity.user;
    const {full_name:fullName,name}=user.user_metadata;
    const ownerName=typeof fullName==='string'&&fullName.trim()?fullName:typeof name==='string'?name:'';
    setData(previous=>({...previous,email:user.email||'',ownerName}));
    const response=await fetch('/api/workspace',{cache:'no-store',signal:controller.signal});
    const result=await response.json();
    if(!active||controller.signal.aborted)return;
    if(response.ok&&result.workspace?.id){router.replace('/workspace');return;}
    if(response.status===404&&result.code==='NO_WORKSPACE'){setAccountCheck('ready');return;}
    throw new Error(result.error||'Unable to check your existing school workspace.');
   }catch(error){
    if(active&&!controller.signal.aborted){
     setCheckError((error as Error).message);
     setAccountCheck('error');
    }
   }finally{clearTimeout(timeout);}
  }
  void check();
  return()=>{active=false;clearTimeout(timeout);controller.abort();};
 },[router,checkAttempt]);

 useLayoutEffect(()=>{growAddress(address.current);},[data.address]);

 function move(next:number,field='registration-heading'){
  if(submitting.current)return;
  focusTarget.current=field;
  setDirection(next>step?1:-1);
  setStep(next);
  setErrors({});
  setNotice('');
 }
 function focusStep(heading:HTMLHeadingElement|null){
  if(!heading||!focusTarget.current)return;
  const target=focusTarget.current;
  focusTarget.current=null;
  // Wait until the stage has committed so all fields are mounted.
  queueMicrotask(()=>{
   const field=document.getElementById(target)??heading;
   field.focus({preventScroll:true});
   field.scrollIntoView({block:'nearest'});
  });
 }
 function change(key:keyof Registration,value:string){
  setData(previous=>({...previous,[key]:value}));
  clearError(key);
 }
 function clearError(key:string){setErrors(previous=>({...previous,[key]:''}));}
 function invalid(next:Record<string,string>){
  setErrors(next);
  const first=Object.keys(next)[0];
  if(!first)return false;
  const field=(first==='board'?document.getElementById('register-custom-board'):null)??document.getElementById('register-'+first);
  field?.focus({preventScroll:true});
  field?.scrollIntoView({block:'nearest'});
  return true;
 }
 async function next(event:FormEvent){
  event.preventDefault();
  if(submitting.current)return;
  if(step===0){
   const nextErrors:Record<string,string>={};
   if(data.ownerName.trim().length<2)nextErrors.ownerName='Enter your full name.';
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))nextErrors.email='Enter a valid work email.';
   if(password.length<8||!/[a-z]/i.test(password)||!/[0-9]/.test(password))nextErrors.password='Use 8+ characters with a letter and a number.';
   if(password!==confirm||!confirm)nextErrors.confirm='Passwords must match.';
   if(invalid(nextErrors))return;
   setSentAt(Date.now());
   setCode('');
   move(1);
   return;
  }
  if(step===1){
   if(Date.now()-sentAt>300000){invalid({code:'The preview code expired. Request a new code.'});return;}
   if(code!=='246810'){invalid({code:'Enter the six-digit preview code shown below.'});return;}
   move(2);
   return;
  }
  if(step===2){
   const fieldErrors=schoolRegistrationErrors(data);
   if(!fieldErrors.slug&&!liveSupabase&&schoolSlugTaken(data.slug))fieldErrors.slug='This workspace address is already used. Choose another.';
   if(!invalid(fieldErrors))move(3);
   return;
  }
  submitting.current=true;
  setBusy(true);
  setErrors({});
  function failed(error:unknown){
   setErrors({form:(error as Error).message});
   submitting.current=false;
   setBusy(false);
  }
  if(liveSupabase){
   try{
    await createCloudWorkspace(data);
    router.replace('/workspace');
    router.refresh();
   }catch(error){failed(error);}
   return;
  }
  timer.current=setTimeout(()=>{
   try{
    const owner=createSchoolPreview(Object.fromEntries(Object.entries(data).map(([key,value])=>[key,value.trim()])) as Registration);
    startDemoSession(false,owner);
    setPassword('');
    setConfirm('');
    router.replace('/workspace');
   }catch(error){failed(error);}
  },350);
 }

 function input(key:keyof Registration,label:string,placeholder:string,autoComplete='off',type='text'){
  const id='register-'+key;
  const slug=key==='slug';
  const addressHint=slug?'registration-full-address':undefined;
  return <div className={'account-signup-field registration-field'+(slug||(key==='ownerName'&&step===2)?' registration-wide':'')}>
   <label id={id+'-label'} htmlFor={id}>{label}</label>
   <div className={'account-signup-input'+(slug?' registration-slug':'')} data-invalid={!!errors[key]}>
    <input id={id} name={key} type={type} value={data[key]} maxLength={key==='email'?254:80} autoComplete={autoComplete}
     autoCapitalize={slug?'none':key==='name'||key==='city'?'words':undefined} spellCheck={slug?false:undefined}
     autoCorrect={slug?'off':undefined} placeholder={placeholder} disabled={busy} aria-labelledby={slug?id+'-label':undefined}
     onChange={event=>change(key,event.target.value)} aria-invalid={!!errors[key]}
     aria-describedby={[errors[key]?'error-'+key:null,addressHint,slug?'registration-slug-help':null].filter(Boolean).join(' ')||undefined}/>
    {slug&&<label htmlFor={id} aria-hidden="true" className="registration-suffix">.academyos.app</label>}
   </div>
   <FieldError id={'error-'+key} message={errors[key]}/>
   {slug&&<>
    <span className="sr-only" id={addressHint}>Your address will be {data.slug||'your workspace name'}.academyos.app</span>
    <p className="registration-help" id="registration-slug-help">{liveSupabase?'Your unique school workspace address. Share its code with your school community.':'Your school’s local preview address. No domain is registered.'}</p>
   </>}
  </div>;
 }

 const headingNote=step===0?<>Already have an account? <Link href="/login">Sign in</Link></>
  :step===1?'Confirm your owner email before creating a workspace.'
  :step===2?(liveSupabase?'Your email is already verified. Continue setting up your school below.':'The essentials today. We’ll guide you through the rest.')
  :'Review your details, then make the workspace your own.';

 return <section className="account-signup-form registration-mac" data-ui="mac" data-registration-step={step+1} aria-labelledby="registration-heading">
  {accountCheck!=='ready'?<div className="registration-check">
   <h1 id="registration-heading">{accountCheck==='checking'?'Finding your school.':'Reconnect to your school.'}</h1>
   <p className="registration-help" role={accountCheck==='error'?'alert':'status'}>{accountCheck==='checking'?'Checking your account and existing school workspace…':checkError}</p>
   {accountCheck==='checking'?<RainbowLoader size="section"/>:<button className="account-signup-submit" onClick={()=>setCheckAttempt(attempt=>attempt+1)}>Try again<ArrowRight size={16}/></button>}
   <Link className="registration-back" href="/login"><ArrowLeft size={14}/>Back to sign in</Link>
  </div>:<>
   <RegistrationProgress step={step} onSchool={()=>move(2)}/>
   <motion.div layout={reduced?false:'size'} transition={dashboardTransition.base}>
    <AnimatePresence initial={false} mode="wait" custom={direction}>
     <RegistrationStage key={step} animate={direction!==0}>
      <header className="registration-heading">
       <h1 ref={focusStep} tabIndex={-1} id="registration-heading">{titles[step]}</h1>
       <p>{headingNote}</p>
      </header>
      <form className="registration-form" onSubmit={next} noValidate aria-busy={busy}>
       {step===0&&<>
        <div className="registration-fields">
         {input('ownerName','Your full name','e.g. Ananya Sharma','name')}
         {input('email','Work email address','you@school.com','email','email')}
         <PasswordField name="password" label="Create password" value={password} placeholder="At least 8 characters, a letter and a number" error={errors.password} onChange={value=>{setPassword(value);clearError('password');}}/>
         <PasswordField name="confirm" label="Confirm password" value={confirm} placeholder="Enter your password again" error={errors.confirm} onChange={value=>{setConfirm(value);clearError('confirm');}}/>
        </div>
        <p className="registration-help">School owner / authorised administrator · Local preview. Passwords are not saved or sent.</p>
       </>}
       {step===1&&<>
        <p className="registration-help"><strong>{data.email.trim()}</strong> · Verification preview <button type="button" className="registration-edit" onClick={()=>move(0)}>Change</button></p>
        <div className="account-signup-field registration-field">
         <label htmlFor="register-code">Six-digit verification code</label>
         <div className="account-signup-input" data-invalid={!!errors.code}>
          <input id="register-code" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Enter email code"
           onChange={event=>{setCode(event.target.value.replace(/\D/g,''));setErrors({});}}
           aria-invalid={!!errors.code} aria-describedby={errors.code?'error-code register-code-help':'register-code-help'}/>
         </div>
         <FieldError id="error-code" message={errors.code}/>
        </div>
        <p className="registration-help" id="register-code-help">Demo code <strong>246810</strong>. No email was sent. Code expires after 5 minutes.</p>
        <div className="registration-demo-actions">
         <button type="button" className="registration-edit" onClick={()=>{setCode('246810');setErrors({});}}>Use preview code</button>
         <button type="button" className="registration-edit" onClick={()=>{setSentAt(Date.now());setCode('');setErrors({});setNotice('A fresh preview code is ready. No email was sent.');}}>Request a new preview code</button>
        </div>
       </>}
       {step===2&&<div className="registration-fields">
        {liveSupabase&&input('ownerName','Your full name','e.g. Ananya Sharma','name')}
        {input('name','School name','e.g. Riverdale Public School','organization')}
        <PhoneNumberField variant="mac" value={data.phone} onChange={value=>change('phone',value)} error={errors.phone} disabled={busy}/>
        <SchoolBoardField variant="mac" value={data.board} onChange={value=>change('board',value)} error={errors.board} disabled={busy}/>
        {input('city','Main campus city','e.g. Bengaluru','address-level2')}
        <div className="account-signup-field registration-field registration-wide">
         <label htmlFor="register-address">School address</label>
         <textarea className="account-signup-input registration-address" ref={node=>{address.current=node;growAddress(node);}}
          id="register-address" name="address" autoComplete="street-address" required rows={2} minLength={5} maxLength={500}
          placeholder="Street, area, state / region, postal code and country" value={data.address} disabled={busy}
          onChange={event=>change('address',event.target.value)} data-invalid={!!errors.address}
          aria-invalid={!!errors.address} aria-describedby={errors.address?'error-address':undefined}/>
         <FieldError id="error-address" message={errors.address}/>
        </div>
        {input('slug','Workspace address','riverdale-school')}
       </div>}
       {step===3&&<>
        <div className="registration-review">
         <ReviewGroup title="Owner" icon={<UserRound size={15} strokeWidth={1.5} aria-hidden="true"/>}>
          <ReviewRow label="Email"><span className="registration-owner-email">{data.email}</span>
           {liveSupabase&&<span className="registration-verified"><CheckCircle2 size={14} aria-hidden="true"/>Verified</span>}
          </ReviewRow>
         </ReviewGroup>
         <ReviewGroup title="School" icon={<School size={15} strokeWidth={1.5} aria-hidden="true"/>}
          edit={()=>move(2,'register-name')} label="Edit school details">
          <ReviewRow label="School name">{data.name}</ReviewRow>
          <ReviewRow label="Board">{data.board}</ReviewRow>
          <ReviewRow label="Campus city">{data.city}</ReviewRow>
          <ReviewRow label="Contact number">{data.phone}</ReviewRow>
          <ReviewRow label={<><MapPin size={14} strokeWidth={1.5} aria-hidden="true"/>School address</>}>{data.address}</ReviewRow>
         </ReviewGroup>
         <ReviewGroup title="Workspace" icon={<Globe size={15} strokeWidth={1.5} aria-hidden="true"/>}
          edit={()=>move(2,'register-slug')} label="Edit workspace address">
          <ReviewRow label="Workspace address">{data.slug}<span className="registration-review-suffix">.academyos.app</span></ReviewRow>
         </ReviewGroup>
        </div>
        <p className="registration-help">{liveSupabase?'Your workspace will be linked to your verified owner account. Next: campuses, academic year, your team and branding.':'Browser-local preview. No real school accounts are created. Next: campuses, academic year, your team and branding.'}</p>
       </>}
       {errors.form&&<div className="registration-alert" role="alert" tabIndex={-1} ref={node=>node?.focus()}>
        <CircleAlert size={16} aria-hidden="true"/><p>{errors.form}</p>
       </div>}
       <button className="account-signup-submit registration-primary" type="submit" disabled={busy}>
        {busy?<><LoaderCircle className="registration-spinner" size={16} aria-hidden="true"/>Creating workspace…</>
         :<>{actions[step]}<ArrowRight size={16} aria-hidden="true"/></>}
       </button>
       {step>0&&(!liveSupabase||step===3)&&
        <button type="button" className="registration-back" disabled={busy} onClick={()=>move(step-1)}>
         <ArrowLeft size={14} aria-hidden="true"/>Back to {backLabels[step]}
        </button>}
       {step===0&&<Link href="/signup/join" className="registration-back">Have a school invitation? <strong>Join your school</strong><ArrowRight size={14}/></Link>}
       <span className="sr-only" role="status">{notice}</span>
      </form>
     </RegistrationStage>
    </AnimatePresence>
   </motion.div>
  </>}
 </section>;
}

function growAddress(node:HTMLTextAreaElement|null){
 if(!node||CSS.supports('field-sizing','content'))return;
 node.style.height='auto';
 node.style.height=`${node.scrollHeight+2}px`;
}
