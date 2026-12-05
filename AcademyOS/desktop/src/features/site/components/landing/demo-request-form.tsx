'use client';

import Link from 'next/link';
import { ArrowRight, Check, Info, School, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { demoInquiryRecipient } from '@/features/site/lib/school-inquiry-contact';
import { AnimatedEmailInput } from '@/shared/ui/animated-email-input';
import { RainbowLoader } from '@/shared/ui/rainbow-loader';
import { trackPublicEvent } from '@/features/site/lib/public-analytics';

const unavailable = 'Demo requests are temporarily unavailable. Please try again later.';
const contactFields = [
  { name: 'name', label: 'Your name', placeholder: 'e.g. Priya Sharma', autoComplete: 'name', maxLength: 100, icon: UserRound },
  { name: 'school', label: 'School name', placeholder: 'e.g. Riverdale High', autoComplete: 'organization', maxLength: 160, icon: School },
] as const;
type RequiredField = (typeof contactFields)[number]['name'] | 'email';

function isRequiredField(name: string): name is RequiredField {
  return name === 'name' || name === 'school' || name === 'email';
}

function fieldError(name: RequiredField, input: HTMLInputElement) {
  if (input.validity.valid) return '';
  if (name === 'email') return 'Enter a valid work email.';
  return name === 'name' ? 'Enter your name.' : 'Enter your school name.';
}

export function DemoRequestForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<{message: string; deliveryFailed: boolean} | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RequiredField, string>>>({});
  const [emailValid, setEmailValid] = useState(false);
  const successHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sent) successHeading.current?.focus({ preventScroll: true });
  }, [sent]);

  function showFieldError(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !isRequiredField(input.name)) return;
    const { name } = input;
    const message = fieldError(name, input);
    event.preventDefault();
    setFieldErrors(current => ({ ...current, [name]: message }));
    if (event.currentTarget.querySelector(':invalid') === input) input.focus();
  }

  function updateFieldFeedback(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !isRequiredField(input.name)) return;
    const { name, value, validity } = input;
    const message = fieldError(name, input);
    if (name === 'email') setEmailValid(Boolean(value) && validity.valid);
    setFieldErrors(current => current[name] ? { ...current, [name]: message } : current);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/demo-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        setError({ message: result?.error || unavailable, deliveryFailed: response.status >= 500 || !result });
        return;
      }
      setSent(true);
      trackPublicEvent('demo_request_submitted');
    } catch {
      setError({ message: unavailable, deliveryFailed: true });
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
          <div className="demo-request-contact-fields">
            {contactFields.map(({ icon: FieldIcon, ...field }) => (
              <div className="demo-request-field" key={field.name}>
                <label htmlFor={`demo-${field.name}`}>{field.label}</label>
                <div className="demo-request-control">
                  <FieldIcon size={18} strokeWidth={1.75} aria-hidden="true"/>
                  <input id={`demo-${field.name}`} name={field.name} type="text" autoComplete={field.autoComplete}
                    placeholder={field.placeholder} maxLength={field.maxLength} pattern={'.*\\S.*'} required disabled={busy}
                    aria-invalid={Boolean(fieldErrors[field.name])}
                    aria-describedby={fieldErrors[field.name] ? `demo-${field.name}-error` : undefined}/>
                </div>
                <p id={`demo-${field.name}-error`} className="demo-request-field-error" aria-live="polite">{fieldErrors[field.name]}</p>
              </div>
            ))}
          </div>
          <div className="demo-request-field">
            <label htmlFor="demo-email">Work email</label>
            <div className="demo-request-control">
              <AnimatedEmailInput id="demo-email" name="email" containerClassName="demo-request-email"
                autoComplete="email" inputMode="email" placeholder="you@your-school.edu" maxLength={254} pattern={'.+@.+\\..+'} required disabled={busy}
                aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'demo-email-error' : undefined}
                onBlur={event => {
                  const input = event.currentTarget;
                  const message = fieldError('email', input);
                  if (input.value && message) setFieldErrors(current => ({ ...current, email: message }));
                }}/>
              {emailValid && <Check className="demo-request-email-check" size={18} strokeWidth={1.75} aria-hidden="true"/>}
            </div>
            <p id="demo-email-error" className="demo-request-field-error" aria-live="polite">{fieldErrors.email}</p>
          </div>
          <div className="demo-request-field">
            <label htmlFor="demo-notes">What would you like to see? <span>Optional</span></label>
            <textarea className="demo-request-notes" id="demo-notes" name="notes" rows={3} maxLength={600} disabled={busy}
              placeholder="e.g. We’d like to see how admissions and parent communication work."/>
          </div>
          <div hidden><label>Website <input name="website" autoComplete="off" tabIndex={-1}/></label></div>
          {error && <p role="alert" className="demo-request-error">
            <Info size={18} strokeWidth={1.75} aria-hidden="true"/>
            <span>{error.message}{error.deliveryFailed && <> You can also email us at <a href={`mailto:${demoInquiryRecipient}`}>{demoInquiryRecipient}</a>.</>}</span>
          </p>}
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
