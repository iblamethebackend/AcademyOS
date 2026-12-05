'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { signupPauseMessage } from '@/features/account/lib/signup-availability';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { AnimatedEmailInput } from '@/shared/ui/animated-email-input';

const fields = [
  { name: 'name', label: 'Your name', type: 'text', autoComplete: 'name', maxLength: 100, icon: 'people' },
  { name: 'school', label: 'School name', type: 'text', autoComplete: 'organization', maxLength: 160, icon: 'school' },
  { name: 'email', label: 'Work email', type: 'email', autoComplete: 'email', maxLength: 254, icon: 'mail' },
] as const;

export function PreregistrationForm({ available }: { available: boolean }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setReady(true); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/preregister', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(values)),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error || 'We couldn’t submit your pre-registration. Please try again.');
      } else {
        setSubmitted(true);
      }
    } catch {
      setError('We couldn’t submit your pre-registration. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signup-content register-content preregistration-content">
      <div className="login-introduction">
        <h2>{signupPauseMessage}</h2>
        <p>{available
          ? 'Pre-register your school and we’ll use your work email to contact you about registration.'
          : 'Pre-registration will be available soon.'}</p>
      </div>
      {available && !submitted && (
        <form method="post" className="login-form" onSubmit={submit} aria-busy={busy} aria-label="School pre-registration">
          {fields.map(({ name, label, icon, ...input }) => (
            <div className="login-field" key={name}>
              <label htmlFor={`preregister-${name}`}>{label}</label>
              {input.type === 'email' ? (
                <AnimatedEmailInput containerClassName="login-input" id={`preregister-${name}`} name={name} autoComplete={input.autoComplete} maxLength={input.maxLength} required disabled={busy}/>
              ) : <div className="login-input">
                <Icon name={icon} size={18}/>
                <input {...input} id={`preregister-${name}`} name={name} required disabled={busy}/>
              </div>}
            </div>
          ))}
          <div hidden><label>Website <input name="website" autoComplete="off" tabIndex={-1}/></label></div>
          {error && <div className="login-form-error" role="alert"><Icon name="warning" size={18}/><p>{error}</p></div>}
          <button className="login-submit" type="submit" disabled={!ready || busy}>
            {busy ? 'Submitting…' : 'Pre-register your school'} <Icon name="arrow" size={18}/>
          </button>
        </form>
      )}
      <div role="status">{submitted && <p className="info-note">Thanks. We’ve received your pre-registration.</p>}</div>
      <Link href="/login" className="login-retry">Already have an account? Sign in</Link>
    </div>
  );
}
