'use client';

import Link from 'next/link';
import { ArrowRight, CalendarCheck, Check, CircleAlert, CreditCard, Eye, EyeOff, House, Info, Landmark, LockKeyhole, Mail, Users } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { SignupRole } from '@/lib/account-routing';
import { BrandMark } from './brand';
import { AnimatedBackground } from './motion-primitives/animated-background';
import { RainbowLoader } from './ui/rainbow-loader';
import './account-signup.css';
import './account-signup-mac.css';

type SignupFormProps = {
  blocked: boolean;
  pending: 'form' | 'google' | null;
  error: string;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>, role: SignupRole) => void;
  onGoogleSignUp: (role: SignupRole) => void;
  googleIcon: ReactNode;
  initialEmail?: string;
  initialRole?: SignupRole;
};

const pauseTooltip = 'Signups are temporarily paused.';
const strengthLabels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'];
const segmentTransition = { layout: { type: 'spring', stiffness: 500, damping: 40, mass: .75 }, opacity: { duration: .12 } } as const;

export function AccountSignupForm({ blocked, pending, error, message, onSubmit, onGoogleSignUp, googleIcon, initialEmail = '', initialRole = 'school' }: SignupFormProps) {
  const [accountType, setAccountType] = useState<SignupRole>(initialRole);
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
    onSubmit(event, accountType);
  }

  return (
    <section className="account-signup-form account-signup-create" data-ui="mac" aria-labelledby="account-signup-title">
      <div className="auth-form-heading">
        <h1 id="account-signup-title">Create an account</h1>
        <Link href="/login">Sign in</Link>
      </div>
      {blocked && <p className="account-signup-notice signup-enter" role="status"><Info size={17} aria-hidden="true"/>New account signups are temporarily paused.</p>}

      <fieldset className="account-signup-type signup-enter" disabled={!!pending}>
        <legend className="signup-sr-only" id="account-signup-type-label">Account type</legend>
        <div className="account-signup-type-options" role="radiogroup" aria-labelledby="account-signup-type-label">
          <MotionConfig reducedMotion="user">
            <AnimatedBackground value={accountType} transition={segmentTransition}>
              <label data-id="school">
                <input className="signup-sr-only" type="radio" name="accountType" value="school" checked={accountType === 'school'} onChange={() => setAccountType('school')}/>
                <span className="signup-segment-label"><Landmark size={14} strokeWidth={1.5} aria-hidden="true"/>School</span>
              </label>
              <label data-id="employee">
                <input className="signup-sr-only" type="radio" name="accountType" value="employee" checked={accountType === 'employee'} onChange={() => setAccountType('employee')}/>
                <span className="signup-segment-label"><Users size={14} strokeWidth={1.5} aria-hidden="true"/>Employee</span>
              </label>
              <label data-id="family">
                <input className="signup-sr-only" type="radio" name="accountType" value="family" checked={accountType === 'family'} onChange={() => setAccountType('family')}/>
                <span className="signup-segment-label"><House size={14} strokeWidth={1.5} aria-hidden="true"/>Family</span>
              </label>
            </AnimatedBackground>
          </MotionConfig>
        </div>
      </fieldset>
      {accountType !== 'school' && <p className="account-signup-role-hint">Use the email address your school approved.</p>}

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
          <div aria-live="polite">{emailInvalid && <p id="account-signup-email-error" className="account-signup-error"><CircleAlert size={14} aria-hidden="true"/>Enter a valid email address.</p>}</div>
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
          <button type="submit" className="account-signup-submit" disabled={blocked || !!pending}>
            {pending === 'form' ? <><RainbowLoader size="inline"/>Creating account…</> : <>Sign up <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true"/></>}
          </button>
          {blocked && <span className="account-signup-tooltip" role="tooltip" id="signup-paused-hint">{pauseTooltip}</span>}
        </div>
        <div className="account-signup-divider signup-enter">OR</div>
        <button className="account-signup-google signup-enter" type="button" onClick={() => onGoogleSignUp(accountType)} disabled={blocked || !!pending}>
          {pending === 'google' ? <><RainbowLoader size="inline"/>Opening Google…</> : <>{googleIcon}Continue with Google</>}
        </button>
        <p className="account-signup-legal signup-enter">By signing up, you accept our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</p>
      </form>
    </section>
  );
}

export function SignupBrandPanel() {
  return (
    <aside className="signup-brand-panel" aria-label="AcademyOS product preview">
      <div className="signup-brand-grid" aria-hidden="true"/>
      <div className="signup-brand-content">
        <figure className="signup-brand-quote">
          <blockquote>Your school.<br/>One connected system.</blockquote>
          <figcaption>
            <span className="signup-brand-avatar"><BrandMark/></span>
            <span><strong>AcademyOS</strong><small>School operating system</small></span>
          </figcaption>
        </figure>
        <div className="signup-preview" aria-label="Illustrative school metrics">
          <span className="signup-sample-label">Sample school activity</span>
          <div className="signup-preview-cards">
            <div className="signup-preview-attendance">
              <span><CalendarCheck size={17} aria-hidden="true"/>Attendance</span>
              <strong>98%</strong>
              <small>Today</small>
            </div>
            <div className="signup-preview-fees">
              <span><CreditCard size={17} aria-hidden="true"/>Fees collected</span>
              <strong>₹1.24L</strong>
              <svg viewBox="0 0 100 30" fill="none" aria-hidden="true">
                <path d="M2 27L19 23L34 25L48 14L65 16L80 7L98 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </div>
        </div>
        <ul className="signup-brand-badges">
          <li><Mail size={14} aria-hidden="true"/>Email verification</li>
          <li><Users size={14} aria-hidden="true"/>School-managed access</li>
          <li><CreditCard size={14} aria-hidden="true"/>No card needed to sign up</li>
        </ul>
      </div>
    </aside>
  );
}
