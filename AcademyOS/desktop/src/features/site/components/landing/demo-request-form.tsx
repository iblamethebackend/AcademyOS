'use client';

import Link from 'next/link';
import { ArrowRight, Check, Info, School, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatedEmailInput } from '@/shared/ui/animated-email-input';
import { RainbowLoader } from '@/shared/ui/rainbow-loader';
import { trackPublicEvent } from '@/features/site/lib/public-analytics';

const unavailable = 'Demo requests are temporarily unavailable. Please try again later.';
const contactFields = [
  { name: 'name', label: 'Your name', autoComplete: 'name', maxLength: 100, icon: UserRound },
  { name: 'school', label: 'School name', autoComplete: 'organization', maxLength: 160, icon: School },
] as const;
type RequiredField = (typeof contactFields)[number]['name'] | 'email';

function isRequiredField(name: string): name is RequiredField {
  return name === 'name' || name === 'school' || name === 'email';
}

export function DemoRequestForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RequiredField, string>>>({});
  const [emailValid, setEmailValid] = useState(false);
  const [notes, setNotes] = useState('');
  const successHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sent) successHeading.current?.focus({ preventScroll: true });
  }, [sent]);

  function showFieldError(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !isRequiredField(input.name)) return;
    const { name, validationMessage } = input;
    event.preventDefault();
    setFieldErrors(current => ({ ...current, [name]: validationMessage }));
    if (event.currentTarget.querySelector(':invalid') === input) input.focus();
  }

  function updateFieldFeedback(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !isRequiredField(input.name)) return;
    const { name, value, validity, validationMessage } = input;
    if (name === 'email') setEmailValid(Boolean(value) && validity.valid);
    setFieldErrors(current => current[name] ? { ...current, [name]: validationMessage } : current);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/demo-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error || unavailable);
        return;
      }
      setSent(true);
      trackPublicEvent('demo_request_submitted');
    } catch {
      setError(unavailable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="demo-request-card" aria-labelledby={sent ? 'demo-request-received' : 'demo-request-title'}>
      <div className="demo-request-content" data-complete={sent} inert={sent}>
        <h2 id="demo-request-title">Request a walkthrough</h2>
        <form method="post" action="/api/demo-request" onSubmit={submit}
          onInvalid={showFieldError} onInput={updateFieldFeedback} aria-busy={busy} aria-labelledby="demo-request-title">
          {contactFields.map(({ icon: FieldIcon, ...field }) => (
            <div className="demo-request-field" key={field.name}>
              <label htmlFor={`demo-${field.name}`}>{field.label}</label>
              <div className="demo-request-control">
                <FieldIcon size={18} strokeWidth={1.75} aria-hidden="true"/>
                <input id={`demo-${field.name}`} name={field.name} type="text" autoComplete={field.autoComplete}
                  maxLength={field.maxLength} required disabled={busy}
                  aria-invalid={Boolean(fieldErrors[field.name])}
                  aria-describedby={fieldErrors[field.name] ? `demo-${field.name}-error` : undefined}/>
              </div>
              <p id={`demo-${field.name}-error`} className="demo-request-field-error" aria-live="polite">{fieldErrors[field.name]}</p>
            </div>
          ))}
          <div className="demo-request-field">
            <label htmlFor="demo-email">Work email</label>
            <div className="demo-request-control">
              <AnimatedEmailInput id="demo-email" name="email" containerClassName="demo-request-email"
                autoComplete="email" inputMode="email" placeholder="you@school.edu" maxLength={254} required disabled={busy}
                aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'demo-email-error' : undefined}
                onBlur={event => {
                  const { value, validationMessage } = event.currentTarget;
                  if (value && validationMessage) setFieldErrors(current => ({ ...current, email: validationMessage }));
                }}/>
              {emailValid && <Check className="demo-request-email-check" size={18} strokeWidth={1.75} aria-hidden="true"/>}
            </div>
            <p id="demo-email-error" className="demo-request-field-error" aria-live="polite">{fieldErrors.email}</p>
          </div>
          <div className="demo-request-field">
            <label htmlFor="demo-notes">What would you like to see? <span>Optional</span></label>
            <div className="demo-request-notes" data-value={notes}>
              <textarea id="demo-notes" name="notes" rows={3} maxLength={600} disabled={busy}
                value={notes} onChange={event => setNotes(event.target.value)}/>
            </div>
          </div>
          <div hidden><label>Website <input name="website" autoComplete="off" tabIndex={-1}/></label></div>
          {error && <p role="alert" className="demo-request-error"><Info size={18} strokeWidth={1.75} aria-hidden="true"/>{error}</p>}
          <button className="public-primary demo-request-submit" type="submit" disabled={busy}>
            {busy ? <><RainbowLoader size="inline"/>Sending…</> : <>Request a demo <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true"/></>}
          </button>
        </form>
        <p className="demo-request-privacy"><Link href="/privacy">Privacy Policy</Link></p>
      </div>
      <div className="demo-request-success" role="status">
        {sent && <>
          <span className="demo-request-success-mark"><Check size={30} strokeWidth={1.75} aria-hidden="true"/></span>
          <h2 id="demo-request-received" ref={successHeading} tabIndex={-1}>Request received</h2>
          <p>Thanks. We’ll reach out to your work email to arrange a time.</p>
          <Link href="/platform/try-now" className="demo-request-secondary">
            Explore the platform <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true"/>
          </Link>
        </>}
      </div>
    </section>
  );
}
