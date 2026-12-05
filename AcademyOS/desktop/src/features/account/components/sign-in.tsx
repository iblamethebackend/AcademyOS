'use client';

import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Info, LockKeyhole } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatedEmailInput } from '@/shared/ui/animated-email-input';
import { SignInLoader } from './sign-in-loader';
import { MacSpinner, useHydrated } from '@/shared/ui/mac-entry';
import '@/features/account/styles/account-signup.css';
import '@/features/account/styles/account-signup-mac.css';
import './sign-in.css';

interface SignInPageProps {
  title?: ReactNode;
  description?: ReactNode;
  onSignIn: (event: FormEvent<HTMLFormElement>) => void;
  onGoogleSignIn?: () => void;
  onResetPassword?: () => void;
  onBackToSignIn?: () => void;
  localPreview?: boolean;
  recovery?: boolean;
  pending?: 'form' | 'google' | null;
  error?: string;
  message?: string;
}

const rememberedEmailKey = 'academyos.remembered-sign-in-email';

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15z"/>
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44z"/>
      <path fill="#FBBC05" d="M12.6 27.5a12 12 0 0 1 0-7V15H5.8a20 20 0 0 0 0 18z"/>
      <path fill="#EA4335" d="M24 12.1c3 0 5.6 1 7.7 3l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.5c1.6-4.8 6.1-8.4 11.4-8.4z"/>
    </svg>
  );
}

export function SignInPage({
  title = 'Welcome back',
  description = 'Sign in to your school’s AcademyOS workspace.',
  onSignIn,
  onGoogleSignIn,
  onResetPassword,
  onBackToSignIn,
  localPreview = false,
  recovery = false,
  pending,
  error,
  message,
}: SignInPageProps) {
  const id = useId();
  const emailInput = useRef<HTMLInputElement>(null);
  const previousRecovery = useRef(recovery);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(false);
  const hydrated = useHydrated();
  const signingIn = pending === 'form' && !recovery;
  const submitLabel = recovery ? 'Send reset link' : 'Sign in';

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem(rememberedEmailKey);
      if (savedEmail && emailInput.current && !emailInput.current.value) {
        emailInput.current.value = savedEmail;
        setRememberEmail(true);
      }
    } catch { /* The form works when browser storage is unavailable. */ }
  }, []);

  useEffect(() => {
    if (previousRecovery.current !== recovery) {
      previousRecovery.current = recovery;
      setShowPassword(false);
      emailInput.current?.focus();
    }
  }, [recovery]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !hydrated) return;
    const email = emailInput.current?.value.trim();
    if (!recovery && rememberEmail && email) {
      try { localStorage.setItem(rememberedEmailKey, email); } catch { /* Optional preference. */ }
    }
    onSignIn(event);
  }

  return (
    <section className="account-signup-form academy-signin" data-ui="mac" aria-labelledby={`${id}-title`}>
      <header className="auth-form-heading">
        <h1 id={`${id}-title`}>{recovery ? 'Reset your password' : title}</h1>
      </header>
      <p className="academy-signin-description">{recovery ? 'Enter the email you use for AcademyOS and we’ll send you a link to choose a new password.' : description}</p>
      {localPreview && <div className="account-signup-local" role="note">
        <p><strong>Local preview.</strong> Password sign-in and email links need a connected account service, so they won’t work here. Explore a school instead.</p>
        <div className="account-signup-local-actions">
          <Link href="/register-school">Register a preview school <ArrowRight size={13} aria-hidden="true"/></Link>
          <Link href="/platform/try-now">Tour the platform <ArrowRight size={13} aria-hidden="true"/></Link>
        </div>
      </div>}
      <form method="post" onSubmit={handleSubmit} aria-busy={!!pending}>
        <div className="account-signup-field">
          <label htmlFor={`${id}-email`}>Email</label>
          <AnimatedEmailInput containerClassName="account-signup-input" ref={emailInput} id={`${id}-email`} name="email" autoComplete="username" placeholder="you@school.edu" required disabled={!!pending}/>
        </div>
        {!recovery && (
          <>
            <div className="account-signup-field">
              <label htmlFor={`${id}-password`}>Password</label>
              <div className="account-signup-input">
                <LockKeyhole size={15} strokeWidth={1.6} aria-hidden="true"/>
                <input id={`${id}-password`} name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required disabled={!!pending}/>
                <button type="button" className="account-signup-eye" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls={`${id}-password`} onClick={() => setShowPassword(value => !value)} disabled={!!pending}>
                  {showPassword ? <EyeOff size={15} strokeWidth={1.6} aria-hidden="true"/> : <Eye size={15} strokeWidth={1.6} aria-hidden="true"/>}
                </button>
              </div>
            </div>
            <div className="academy-signin-options">
              <label>
                <input type="checkbox" checked={rememberEmail} disabled={!!pending} onChange={event => {
                  setRememberEmail(event.target.checked);
                  if (!event.target.checked) {
                    try { localStorage.removeItem(rememberedEmailKey); } catch { /* Optional preference. */ }
                  }
                }}/>
                Remember me
              </label>
              {onResetPassword && <button type="button" disabled={!!pending} onClick={onResetPassword}>Forgot password?</button>}
            </div>
          </>
        )}
        {error && <p role="alert" className="account-signup-alert"><Info size={15} aria-hidden="true"/>{error}</p>}
        {message && <p role="status" className="account-signup-notice"><Info size={15} aria-hidden="true"/>{message}</p>}
        <button type="submit" disabled={!!pending || !hydrated} className="account-signup-submit" aria-label={signingIn ? 'Signing in…' : undefined}>
          {signingIn ? <SignInLoader/> : pending === 'form'
            ? <><MacSpinner/>Sending link…</>
            : <>{submitLabel}<ArrowRight size={15} strokeWidth={1.8} aria-hidden="true"/></>}
        </button>
        <span className="academy-sign-in-status" role="status">{signingIn ? 'Signing in…' : ''}</span>
      </form>
      {recovery ? (
        onBackToSignIn && <button type="button" className="academy-signin-back" onClick={onBackToSignIn} disabled={!!pending}>Back to sign in</button>
      ) : onGoogleSignIn && (
        <div className="academy-signin-other">
          <div className="account-signup-divider">OR</div>
          <button type="button" className="account-signup-google" onClick={onGoogleSignIn} disabled={!!pending || !hydrated}>
            {pending === 'google' ? <><MacSpinner/>Opening Google…</> : <><GoogleMark/>Continue with Google</>}
          </button>
        </div>
      )}
      {!recovery && <p className="academy-signin-footer">New to AcademyOS? <Link href="/register-school">Register your school</Link></p>}
    </section>
  );
}
