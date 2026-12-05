'use client';

import Link from 'next/link';
import {ArrowLeft, Check, LoaderCircle, Mail} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {dashboardEase} from '@/shared/lib/motion';
import {
 notifySignupVerified, requestSignupVerification, saveSignupVerification, signupVerifiedEvent,
 type SignupVerification,
} from '@/features/account/lib/signup-verification-client';
import './signup-email-verification.css';

const codeLength = 6;
const nextPage = '/dashboard';

export function SignupStage({id, children}: {id: string; children: ReactNode}) {
 const reduced = useReducedMotion();
 return <motion.div
  data-signup-stage={id}
  initial={{opacity: 0, y: reduced ? 0 : 8}}
  animate={{opacity: 1, y: 0, transition: {duration: .26, ease: dashboardEase}}}
  exit={{opacity: 0, y: reduced ? 0 : -8, transition: {duration: .18, ease: dashboardEase}}}
 >{children}</motion.div>;
}

function VerificationMark({success}: {success: boolean}) {
 return <span className="signup-verification-icon" data-success={success} aria-hidden="true">
  {success ? <Check size={23} strokeWidth={1.7}/> : <Mail size={23} strokeWidth={1.7}/>}
 </span>;
}

export function SignupEmailVerification({
 verification, expiredLink, onResent, onChangeEmail,
}: {
 verification: SignupVerification;
 expiredLink: boolean;
 onResent: (resendAt: number, sent?: boolean) => void;
 onChangeEmail: () => void;
}) {
 const {email, resendAt} = verification;
 const input = useRef<HTMLInputElement>(null);
 const inFlight = useRef(false);
 const completed = useRef(false);
 const checkingStatus = useRef(false);
 const [code, setCode] = useState('');
 const [caret, setCaret] = useState(0);
 const [pending, setPending] = useState<'verify' | 'resend' | 'change' | null>(null);
 const [error, setError] = useState(expiredLink ? 'That verification link is invalid or has expired.' :
  verification.sent === false ? 'We couldn’t send the email. Try resending the code.' : '');
 const [errorCode, setErrorCode] = useState('');
 const [notice, setNotice] = useState('');
 const [success, setSuccess] = useState(false);
 const [now, setNow] = useState(Date.now);
 const seconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
 const locked = ['expired', 'locked', 'session-ended'].includes(errorCode);
 const wrong = errorCode === 'wrong-code';
 const invalid = wrong || locked;

 const finish = useCallback(() => {
  if (completed.current) return;
  completed.current = true;
  saveSignupVerification(null);
  setError('');
  setErrorCode('');
  setSuccess(true);
 }, []);

 useEffect(() => {
  if (!success) return;
  const timer = window.setTimeout(() => location.replace(nextPage), 600);
  return () => window.clearTimeout(timer);
 }, [success]);

 useEffect(() => {
  async function checkStatus() {
   if (completed.current || checkingStatus.current) return;
   checkingStatus.current = true;
   try {
    const {ok, data} = await requestSignupVerification('verification-status', {email});
    if (!cancelled && ok && data.verified === true) finish();
   } catch { /* The next check can recover from a transient connection failure. */ }
   finally { checkingStatus.current = false; }
  }

  function checkWhenVisible() {
   if (document.visibilityState === 'visible') void checkStatus();
  }
  function onStorage(event: StorageEvent) {
   if (event.key === signupVerifiedEvent) void checkStatus();
  }

  let cancelled = false;
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(signupVerifiedEvent); } catch { /* The storage event or polling can take over. */ }
  channel?.addEventListener('message', checkStatus);
  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', checkWhenVisible);
  checkWhenVisible();
  const timer = window.setInterval(checkWhenVisible, 4000);
  return () => {
   cancelled = true;
   channel?.close();
   window.removeEventListener('storage', onStorage);
   document.removeEventListener('visibilitychange', checkWhenVisible);
   window.clearInterval(timer);
  };
 }, [email, finish]);

 useEffect(() => {
  if (!pending && !success && !locked) input.current?.focus({preventScroll: true});
 }, [locked, pending, success]);

 useEffect(() => {
  if (resendAt <= Date.now()) return;
  const timer = window.setInterval(() => {
   const time = Date.now();
   setNow(time);
   if (time >= resendAt) window.clearInterval(timer);
  }, 1000);
  return () => window.clearInterval(timer);
 }, [resendAt]);

 useEffect(() => {
  if (!notice) return;
  const timer = window.setTimeout(() => setNotice(''), 3000);
  return () => window.clearTimeout(timer);
 }, [notice]);

 async function run(kind: 'verify' | 'resend' | 'change', value?: string) {
  if (inFlight.current || completed.current) return;
  inFlight.current = true;
  setPending(kind);
  setNotice('');
  try {
   const action = kind === 'verify' ? 'verify-code' : kind === 'resend' ? 'resend-code' : 'cancel-verification';
   const {ok, data} = await requestSignupVerification(action, {code: value});
   if (completed.current) return;
   const serverResendAt = Date.parse(data.resendAt ?? '');
   if (Number.isFinite(serverResendAt)) {
    setNow(Date.now());
    onResent(serverResendAt, kind === 'resend' && ok ? true : undefined);
   }
   if (!ok) {
    if (data.code === 'wrong-code' || data.code === 'locked' || data.code === 'expired' || data.code === 'session-ended') {
     setErrorCode(data.code);
     setCode('');
     setCaret(0);
    }
    setError(data.error || 'Something went wrong. Try again.');
    return;
   }
   if (kind === 'verify') {
    notifySignupVerified();
    finish();
   } else if (kind === 'resend') {
    setCode('');
    setCaret(0);
    setError('');
    setErrorCode('');
    setNotice('New code sent.');
   } else {
    onChangeEmail();
   }
  } catch {
   setError('We couldn’t connect. Try again in a moment.');
  } finally {
   inFlight.current = false;
   setPending(null);
  }
 }

 function enterCode(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, codeLength);
  setCode(digits);
  if (wrong) {
   setError('');
   setErrorCode('');
  }
  if (digits.length === codeLength) void run('verify', digits);
 }

 function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (!locked && code.length === codeLength) void run('verify', code);
 }

 return <section className="account-signup-form signup-verification" data-ui="mac" aria-labelledby="signup-verification-title">
  <VerificationMark success={success}/>
  <div className="auth-form-heading signup-verification-heading">
   <h1 id="signup-verification-title">{success ? 'Email verified' : 'Check your email'}</h1>
   {!success && <Link href="/login">Sign in</Link>}
  </div>
  <p className="signup-verification-copy" id="signup-verification-instructions">
   {success ? 'Opening AcademyOS…' : verification.sent === false
    ? <>We’ll send a code and link to <strong>{email}</strong> when you resend.</>
    : verification.sent ? <>We sent a 6-digit code and a verification link to <strong>{email}</strong>. Enter the code or click the link.</>
    : <>Enter the 6-digit code or use the verification link for <strong>{email}</strong>.</>}
  </p>
  <span className="signup-sr-only" role="status">
   {success ? 'Email verified.' : verification.sent ? `Check your email. We sent a code to ${email}.`
    : verification.sent === false ? 'Email delivery failed.' : 'Check your email.'}
  </span>
  <form onSubmit={submit}>
   <div className="signup-otp-field" data-invalid={invalid} data-shake={wrong} data-success={success}>
    <div className="signup-otp-slots" aria-hidden="true">
     {Array.from({length: codeLength}, (_, index) => <span key={index} data-active={index === caret}>
      {code[index]}
     </span>)}
    </div>
    <input id="signup-verification-code" ref={input} aria-label="6-digit verification code" aria-invalid={invalid || undefined}
     aria-describedby={error ? 'signup-verification-status' : 'signup-verification-instructions'}
     type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={codeLength}
     spellCheck={false} autoCapitalize="off" required disabled={!!pending || locked || success} value={code}
     onChange={event => enterCode(event.currentTarget.value)}
     onSelect={event => setCaret(Math.min(event.currentTarget.selectionStart ?? 0, codeLength - 1))}
     onClick={event => {
      const slots = event.currentTarget.previousElementSibling?.children;
      const target = event.currentTarget;
      const index = Array.from(slots ?? []).findIndex(slot => event.clientX <= slot.getBoundingClientRect().right);
      const position = index < 0 ? code.length : Math.min(index, code.length);
      target.setSelectionRange(position, position);
      setCaret(Math.min(position, codeLength - 1));
     }}
     onPaste={event => {
      event.preventDefault();
      const digits = event.clipboardData.getData('text').replace(/\D/g, '');
      const {selectionStart, selectionEnd} = event.currentTarget;
      enterCode(digits.length >= codeLength ? digits : code.slice(0, selectionStart ?? 0) + digits + code.slice(selectionEnd ?? 0));
     }}/>
   </div>
   <div className="signup-verification-status" id="signup-verification-status" role="status" data-error={!!error && !pending}>
    {pending === 'verify' ? <><LoaderCircle size={14} aria-hidden="true" className="signup-verification-spinner"/>Verifying…</>
     : pending === 'resend' ? 'Sending…' : success ? '' : error || notice}
   </div>
   {!success && <button className="account-signup-submit" type="submit" disabled={!!pending || locked || code.length !== codeLength}>Verify</button>}
  </form>
  {!success && <div className="signup-verification-actions">
   <div className="signup-resend-row">
    <span>Didn’t get it?</span>
    <button type="button" className="signup-verification-link" disabled={!!pending || seconds > 0 || errorCode === 'session-ended'}
     onClick={() => void run('resend')}>
     {seconds > 0 ? `Resend in ${seconds >= 60 ? `${Math.ceil(seconds / 60)}m` : `${seconds}s`}` : 'Resend code'}
    </button>
   </div>
   <span className="signup-sr-only" role="status">{resendAt > 0 && seconds === 0 ? 'You can request a new code now.' : ''}</span>
   <p>Check your spam folder if you don’t see it.</p>
   <button className="signup-verification-link signup-change-email" type="button" disabled={!!pending} onClick={() => void run('change')}>
    <ArrowLeft size={15} aria-hidden="true"/>Use a different email
   </button>
  </div>}
 </section>;
}

export function SignupVerificationResult({verified}: {verified: boolean}) {
 useEffect(() => {
  if (!verified) return;
  saveSignupVerification(null);
  notifySignupVerified();
  const timer = window.setTimeout(() => location.replace(nextPage), 600);
  return () => window.clearTimeout(timer);
 }, [verified]);

 return <section className="account-signup-form signup-verification" data-ui="mac" aria-labelledby="signup-result-title">
  <VerificationMark success={verified}/>
  <div className="auth-form-heading"><h1 id="signup-result-title">{verified ? 'Email verified' : 'Verification link expired'}</h1></div>
  <p className="signup-verification-copy" role="status">{verified ? 'Opening AcademyOS…' : 'This link is invalid, expired, or has already been used.'}</p>
  <Link className="account-signup-submit" href={verified ? nextPage : '/signup?verification=expired'}>
   {verified ? 'Open AcademyOS' : 'Request a new link'}
  </Link>
 </section>;
}
