'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatedEmailInput } from './animated-email-input';
import { RainbowLoader } from './rainbow-loader';
import { SignInLoader } from './sign-in-loader';
import '@/app/tailwind.css';
import './sign-in.css';

export interface Testimonial {
  avatarSrc: string;
  name: string;
  handle: string;
  text: string;
}

interface SignInPageProps {
  title?: ReactNode;
  description?: ReactNode;
  heroImageSrc?: string;
  testimonials?: Testimonial[];
  onSignIn: (event: FormEvent<HTMLFormElement>) => void;
  onGoogleSignIn?: () => void;
  onResetPassword?: () => void;
  onBackToSignIn?: () => void;
  createAccountHref?: string;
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
  description = 'Sign in to your AcademyOS workspace.',
  heroImageSrc = '/images/sign-in.jpg',
  testimonials = [],
  onSignIn,
  onGoogleSignIn,
  onResetPassword,
  onBackToSignIn,
  createAccountHref = '/signup',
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
  const signingIn = pending === 'form' && !recovery;
  const submitLabel = recovery ? 'Send reset instructions' : 'Sign in';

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
    if (pending) return;
    const email = emailInput.current?.value.trim();
    if (!recovery && rememberEmail && email) {
      try { localStorage.setItem(rememberedEmailKey, email); } catch { /* Optional preference. */ }
    }
    onSignIn(event);
  }

  return (
    <div className="academy-signin font-geist" data-image={!!heroImageSrc}>
      <section className="academy-signin-panel" aria-labelledby={`${id}-title`}>
        <div className="academy-signin-content">
          <header className="academy-signin-heading">
            {localPreview && <p className="academy-signin-preview">Local preview</p>}
            <h1 id={`${id}-title`}>{recovery ? 'Reset your password' : title}</h1>
            <p>{recovery ? 'Enter your email address to request a password reset link.' : description}</p>
          </header>
          <form method="post" onSubmit={handleSubmit} aria-busy={!!pending} className="academy-signin-form">
            <div className="academy-signin-field">
              <label htmlFor={`${id}-email`}>Email address</label>
              <AnimatedEmailInput containerClassName="academy-signin-input" ref={emailInput} id={`${id}-email`} name="email" autoComplete="username" placeholder="you@example.com" required disabled={!!pending}/>
            </div>
            {!recovery && (
              <>
                <div className="academy-signin-field">
                  <label htmlFor={`${id}-password`}>Password</label>
                  <div className="academy-signin-input">
                    <input id={`${id}-password`} name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" required disabled={!!pending}/>
                    <button type="button" className="academy-signin-visibility" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)} disabled={!!pending}>
                      {showPassword ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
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
                    Remember my email
                  </label>
                  {onResetPassword && <button type="button" disabled={!!pending} onClick={onResetPassword}>Forgot password?</button>}
                </div>
              </>
            )}
            {error && <p role="alert" className="academy-signin-feedback" data-error>{error}</p>}
            {message && <p role="status" className="academy-signin-feedback">{message}</p>}
            <button type="submit" disabled={!!pending} className="academy-signin-submit" aria-label={signingIn ? 'Signing in…' : undefined}>
              {signingIn ? <SignInLoader/> : <span>
                {pending === 'form' ? <><RainbowLoader size="inline"/>Sending instructions…</> : <>{submitLabel}<ArrowRight className="academy-signin-arrow" size={17} aria-hidden="true"/></>}
              </span>}
            </button>
            <span className="academy-sign-in-status" role="status">{signingIn ? 'Signing in…' : ''}</span>
          </form>
          {recovery ? (
            onBackToSignIn && <button type="button" className="academy-signin-back" onClick={onBackToSignIn} disabled={!!pending}>Back to sign in</button>
          ) : (
            <div className="academy-signin-other">
              {onGoogleSignIn && <>
                <div className="academy-signin-divider">Or continue with</div>
                <button type="button" className="academy-signin-google" onClick={onGoogleSignIn} disabled={!!pending}>
                  {pending === 'google' ? <><RainbowLoader size="inline"/>Opening Google…</> : <><GoogleMark/>Continue with Google</>}
                </button>
              </>}
              <p>New to AcademyOS? <Link href={createAccountHref}>Create an account</Link></p>
            </div>
          )}
        </div>
      </section>
      {heroImageSrc && <aside className="academy-signin-visual" aria-hidden={testimonials.length ? undefined : true}>
        <Image src={heroImageSrc} alt="" fill sizes="(max-width: 767px) 1px, 50vw" className="academy-signin-image" unoptimized={!heroImageSrc.startsWith('/')}/>
        {!!testimonials.length && <div className="academy-signin-quotes">
          {testimonials.slice(0, 3).map(testimonial => (
            <figure key={testimonial.handle} className="academy-signin-quote">
              <blockquote>{testimonial.text}</blockquote>
              <figcaption className="flex items-center">
                <Image src={testimonial.avatarSrc} alt="" width={36} height={36} unoptimized className="object-cover"/>
                <span><strong>{testimonial.name}</strong><small>{testimonial.handle}</small></span>
              </figcaption>
            </figure>
          ))}
        </div>}
      </aside>}
    </div>
  );
}
