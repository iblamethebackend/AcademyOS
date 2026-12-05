'use client';

import Link from 'next/link';
import { ArrowRight, Check, CircleAlert, Eye, EyeOff, Info, LockKeyhole, Mail } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { SignupInviteCode } from './signup-invite-code';
import { MacSpinner, useHydrated } from '@/shared/ui/mac-entry';
import { googleAuthEnabled, liveSupabase } from '@/shared/lib/supabase/config';
import '@/features/account/styles/account-signup.css';
import '@/features/account/styles/account-signup-mac.css';

type SignupFormProps = {
  blocked: boolean;
  pending: 'form' | 'google' | null;
  error: string;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onGoogleSignUp: (code?: string) => void;
  googleIcon: ReactNode;
  initialEmail?: string;
  inviteCode?: string;
};

const pauseTooltip = 'Signups are temporarily paused.';
const strengthLabels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'];

export function AccountSignupForm({ blocked, pending, error, message, onSubmit, onGoogleSignUp, googleIcon, initialEmail = '', inviteCode }: SignupFormProps) {
  const [email, setEmail] = useState({ entered: false, valid: false });
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordGuideOpened, setPasswordGuideOpened] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [visible, setVisible] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [confirmationTouched, setConfirmationTouched] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const hydrated = useHydrated();
  const submitted = useRef(false);
  const shake = useRef<Animation | null>(null);
  const rules = [
    { text: '8+ characters', met: password.length >= 8 },
    { text: '1 letter', met: /[a-z]/i.test(password) },
    { text: '1 number', met: /[0-9]/.test(password) },
  ];
  const metCount = rules.filter(rule => rule.met).length;
  const withinLimit = new TextEncoder().encode(password).length <= 72;
  const strength = password ? Math.min(metCount + 1, withinLimit ? 4 : 3) : 0;
  const emailInvalid = emailTouched && email.entered && !email.valid;
  const passwordInvalid = passwordTouched && !!password && (metCount < 3 || !withinLimit);
  const confirmationInvalid = confirmationTouched && !!confirmation && confirmation !== password;

  function shakeForm(form: HTMLFormElement) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    shake.current?.cancel();
    shake.current = form.animate(
      [0, -6, 5, -3, 2, 0].map(offset => ({ transform: `translateX(${offset}px)` })),
      { duration: 300, easing: 'ease-out' },
    );
  }

  useEffect(() => {
    if (!error || !submitted.current || !formRef.current) return;
    submitted.current = false;
    shakeForm(formRef.current);
  }, [error]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || pending) return;
    const fields = new FormData(event.currentTarget);
    const enteredPassword = String(fields.get('password') ?? '');
    const enteredConfirmation = String(fields.get('confirmPassword') ?? '');
    if (enteredPassword !== enteredConfirmation) {
      setPassword(enteredPassword);
      setConfirmation(enteredConfirmation);
      setConfirmationTouched(true);
      event.currentTarget.querySelector<HTMLInputElement>('#account-signup-confirm')?.focus();
      shakeForm(event.currentTarget);
      return;
    }
    submitted.current = true;
    onSubmit(event);
  }

  return (
    <section className="account-signup-form account-signup-create" data-ui="mac" aria-labelledby="account-signup-title">
      <div className="auth-form-heading">
        <h1 id="account-signup-title">Create your account</h1>
      </div>
      <p className="account-signup-lede">Start with your email. After you verify it, set up your school or join the one that invited you.</p>
      {blocked && <p className="account-signup-notice signup-enter" role="status"><Info size={15} aria-hidden="true"/>New account sign-ups are paused right now.</p>}
      {blocked && !liveSupabase && <div className="account-signup-local" role="note">
        <p><strong>Local preview.</strong> Accounts need a connected service, but you can still try the full school set-up in this browser.</p>
        <div className="account-signup-local-actions">
          <Link href="/register-school">Register a preview school <ArrowRight size={13} aria-hidden="true"/></Link>
          <Link href="/signup/join">Try a school invitation <ArrowRight size={13} aria-hidden="true"/></Link>
        </div>
      </div>}

      <form ref={formRef} method="post" onSubmit={submit} aria-busy={!!pending}>
        <div className="account-signup-field signup-enter">
          <label htmlFor="account-signup-email">Email</label>
          <div className="account-signup-input" data-invalid={emailInvalid}>
            <Mail size={15} strokeWidth={1.5} aria-hidden="true"/>
            <input id="account-signup-email" type="email" name="email" defaultValue={initialEmail} autoComplete="email" placeholder="you@example.com" required disabled={!!pending}
              aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? 'account-signup-email-error' : undefined}
              onBlur={() => setEmailTouched(true)}
              onChange={event => {
                const value = event.target.value.trim();
                setEmail({ entered: !!value, valid: value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) });
              }}/>
            {email.entered && email.valid && <Check className="account-signup-valid" size={15} role="img" aria-label="Valid email address"/>}
          </div>
          <div aria-live="polite">{emailInvalid && <p id="account-signup-email-error" className="account-signup-error"><CircleAlert size={13} aria-hidden="true"/>Enter a valid email address.</p>}</div>
        </div>

        <div className="account-signup-field signup-enter">
          <label htmlFor="account-signup-password">Password</label>
          <div className="account-signup-input" data-invalid={passwordInvalid}>
            <LockKeyhole size={15} strokeWidth={1.5} aria-hidden="true"/>
            <input id="account-signup-password" name="password" type={visible ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter a password" required disabled={!!pending}
              aria-invalid={passwordInvalid || undefined} aria-describedby={passwordInvalid && !withinLimit ? 'account-signup-password-limit' : 'account-signup-password-hint'}
              onFocus={() => setPasswordGuideOpened(true)}
              onBlur={() => setPasswordTouched(true)} onChange={event => setPassword(event.target.value)}/>
            <button type="button" className="account-signup-eye" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} disabled={!!pending}
              onMouseDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
              {visible ? <EyeOff size={15} strokeWidth={1.5} aria-hidden="true"/> : <Eye size={15} strokeWidth={1.5} aria-hidden="true"/>}
            </button>
          </div>
          <span id="account-signup-password-hint" className="signup-sr-only">Use at least 8 characters, including a letter and a number.</span>
          {(passwordGuideOpened || password.length > 0) && <div className="account-signup-password-guide">
            <div className="account-signup-strength" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength} aria-valuetext={strengthLabels[strength]} data-strength={strength}>
              {[1, 2, 3, 4].map(segment => <span key={segment} data-filled={segment <= strength}/>)}
            </div>
            <ul aria-label="Password requirements">
              {rules.map(rule => <li key={rule.text} data-met={rule.met}>
                <span className="signup-rule-icon" aria-hidden="true">{rule.met && <Check size={11}/>}</span>
                <span className="signup-sr-only">{rule.met ? 'Met. ' : 'Incomplete. '}</span>{rule.text}
              </li>)}
            </ul>
            <p className="signup-sr-only" aria-live="polite">{password && `${metCount} of 3 password requirements met.`}</p>
            {!withinLimit && <p id="account-signup-password-limit" className="account-signup-error" role="status"><CircleAlert size={14} aria-hidden="true"/>Use at most 72 bytes.</p>}
          </div>}
        </div>

        <div className="account-signup-field signup-enter">
          <label htmlFor="account-signup-confirm">Confirm password</label>
          <div className="account-signup-input" data-invalid={confirmationInvalid}>
            <LockKeyhole size={15} strokeWidth={1.5} aria-hidden="true"/>
            <input id="account-signup-confirm" name="confirmPassword" type={confirmationVisible ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter your password" required disabled={!!pending}
              aria-invalid={confirmationInvalid || undefined} aria-describedby={confirmationInvalid ? 'account-signup-confirm-error' : undefined}
              onBlur={() => setConfirmationTouched(true)} onChange={event => setConfirmation(event.target.value)}/>
            <button type="button" className="account-signup-eye" aria-label={confirmationVisible ? 'Hide password confirmation' : 'Show password confirmation'} aria-pressed={confirmationVisible} disabled={!!pending}
              onMouseDown={event => event.preventDefault()} onClick={() => setConfirmationVisible(value => !value)}>
              {confirmationVisible ? <EyeOff size={15} strokeWidth={1.5} aria-hidden="true"/> : <Eye size={15} strokeWidth={1.5} aria-hidden="true"/>}
            </button>
          </div>
          <div aria-live="polite">{confirmationInvalid && <p id="account-signup-confirm-error" className="account-signup-error"><CircleAlert size={14} aria-hidden="true"/>Passwords do not match.</p>}</div>
        </div>

        {error && <p className="account-signup-alert" role="alert"><Info size={17} aria-hidden="true"/>{error}</p>}
        {message && <p className="account-signup-notice" role="status">{message}</p>}
        <div className="account-signup-submit-wrap signup-enter" tabIndex={blocked ? 0 : undefined} aria-describedby={blocked ? 'signup-paused-hint' : undefined}>
          <button type="submit" className="account-signup-submit" disabled={blocked || !!pending || !hydrated}>
            {pending === 'form' ? <><MacSpinner/>Creating account…</> : <>Continue <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true"/></>}
          </button>
          {blocked && <span className="account-signup-tooltip" role="tooltip" id="signup-paused-hint">{pauseTooltip}</span>}
        </div>
        <SignupInviteCode initialCode={inviteCode}/>
        {googleAuthEnabled && <>
          <div className="account-signup-divider signup-enter">OR</div>
          <button className="account-signup-google signup-enter" type="button" onClick={()=>onGoogleSignUp(String(formRef.current ? new FormData(formRef.current).get('signupInviteCode')??'' : ''))} disabled={blocked || !!pending}>
            {pending === 'google' ? <><MacSpinner/>Opening Google…</> : <>{googleIcon}Continue with Google</>}
          </button>
        </>}
        <p className="account-signup-legal signup-enter">By signing up, you accept our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</p>
      </form>
    </section>
  );
}
