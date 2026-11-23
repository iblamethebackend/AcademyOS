'use client';

import Link from 'next/link';
import { ArrowRight, CalendarCheck, Check, CreditCard, Eye, EyeOff, Info, Mail, Shield, Users } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { BrandMark } from './brand';
import { RainbowLoader } from './ui/rainbow-loader';
import './account-signup.css';

type SignupFormProps = {
  blocked: boolean;
  pending: 'form' | 'google' | null;
  error: string;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onGoogleSignUp: () => void;
  googleIcon: ReactNode;
};

const pauseTooltip = 'Signups are temporarily paused.';
const strengthLabels = ['Enter a password', 'Weak', 'Fair', 'Good', 'Strong'];

export function AccountSignupForm({ blocked, pending, error, message, onSubmit, onGoogleSignUp, googleIcon }: SignupFormProps) {
  const [email, setEmail] = useState({ entered: false, valid: false });
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [visible, setVisible] = useState(false);
  const rules = [
    { text: '8+ characters', met: password.length >= 8 },
    { text: 'Contains a letter', met: /[a-z]/i.test(password) },
    { text: 'Contains a number', met: /[0-9]/.test(password) },
  ];
  const metCount = rules.filter(rule => rule.met).length;
  const withinLimit = new TextEncoder().encode(password).length <= 72;
  const strength = password ? Math.min(metCount + 1, withinLimit ? 4 : 3) : 0;
  const emailInvalid = emailTouched && email.entered && !email.valid;
  const passwordInvalid = passwordTouched && !!password && (metCount < 3 || !withinLimit);

  return (
    <section className="account-signup-form" aria-labelledby="account-signup-title">
      <h1 className="signup-enter" id="account-signup-title">Create your <span>AcademyOS</span> account</h1>
      {blocked && <p className="account-signup-notice signup-enter" role="status"><Info size={17} aria-hidden="true"/>New account signups are temporarily paused.</p>}

      <form method="post" onSubmit={onSubmit} aria-busy={!!pending}>
        <div className="account-signup-field signup-enter">
          <label htmlFor="account-signup-email">Email address</label>
          <div className="account-signup-input" data-invalid={emailInvalid}>
            <Mail size={18} aria-hidden="true"/>
            <input id="account-signup-email" type="email" name="email" autoComplete="username" placeholder="you@example.com" required disabled={!!pending}
              aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? 'account-signup-email-error' : undefined}
              onBlur={() => setEmailTouched(true)}
              onChange={event => {
                const value = event.target.value.trim();
                setEmail({ entered: !!value, valid: value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) });
              }}/>
            {email.entered && email.valid && <Check className="account-signup-valid" size={17} role="img" aria-label="Valid email address"/>}
          </div>
          <div aria-live="polite">{emailInvalid && <p id="account-signup-email-error" className="account-signup-error">Enter a valid email address.</p>}</div>
        </div>

        <div className="account-signup-field signup-enter">
          <label htmlFor="account-signup-password">Password</label>
          <div className="account-signup-input" data-invalid={passwordInvalid}>
            <Shield size={18} aria-hidden="true"/>
            <input id="account-signup-password" name="password" type={visible ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 8 characters" required disabled={!!pending}
              aria-invalid={passwordInvalid || undefined} aria-describedby="account-signup-password-guide"
              onBlur={() => setPasswordTouched(true)} onChange={event => setPassword(event.target.value)}/>
            <button type="button" className="account-signup-eye" aria-label={visible ? 'Hide password' : 'Show password'} disabled={!!pending}
              onMouseDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
              {visible ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
            </button>
          </div>
          <div id="account-signup-password-guide" className="account-signup-password-guide">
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
            {passwordInvalid && <p className="account-signup-error">{withinLimit ? 'Use at least 8 characters, including a letter and a number.' : 'Use at most 72 bytes.'}</p>}
          </div>
        </div>

        {error && <p className="account-signup-alert" role="alert"><Info size={17} aria-hidden="true"/>{error}</p>}
        {message && <p className="account-signup-notice" role="status">{message}</p>}
        <div className="account-signup-submit-wrap signup-enter" tabIndex={blocked ? 0 : undefined} aria-describedby={blocked ? 'signup-paused-hint' : undefined}>
          <button type="submit" className="account-signup-submit" disabled={blocked || !!pending}>
            {pending === 'form' ? <><RainbowLoader size="inline"/>Creating account…</> : <>Sign up <ArrowRight size={17} aria-hidden="true"/></>}
          </button>
          {blocked && <span className="account-signup-tooltip" role="tooltip" id="signup-paused-hint">{pauseTooltip}</span>}
        </div>
        <div className="account-signup-divider signup-enter">OR</div>
        <button className="account-signup-google signup-enter" type="button" onClick={onGoogleSignUp} disabled={blocked || !!pending}>
          {pending === 'google' ? <><RainbowLoader size="inline"/>Opening Google…</> : <>{googleIcon}Sign up with Google</>}
        </button>
        <p className="account-signup-legal signup-enter">By signing up you agree to our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</p>
      </form>
      <p className="account-signup-signin">Already have an account? <Link href="/login">Sign in</Link></p>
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
