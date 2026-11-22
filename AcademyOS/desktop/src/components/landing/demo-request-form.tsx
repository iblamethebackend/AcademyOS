'use client';

import { useState, type FormEvent } from 'react';
import { AnimatedEmailInput } from '../ui/animated-email-input';
import { Icon } from '../icons';

const unavailable = 'Demo requests are temporarily unavailable. Please try again later.';

export function DemoRequestForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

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
    } catch {
      setError(unavailable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="demo-request-card" aria-labelledby="demo-request-title">
      <h2 id="demo-request-title">{sent ? 'Request received' : 'Request a walkthrough'}</h2>
      <div role="status">{sent && <p>Thanks. We’ll reach out to your work email to arrange a time.</p>}</div>
      {!sent && <form method="post" action="/api/demo-request" onSubmit={submit} aria-busy={busy}>
        <div className="demo-request-field">
          <label htmlFor="demo-name">Your name</label>
          <input id="demo-name" name="name" autoComplete="name" maxLength={100} required disabled={busy}/>
        </div>
        <div className="demo-request-field">
          <label htmlFor="demo-school">School name</label>
          <input id="demo-school" name="school" autoComplete="organization" maxLength={160} required disabled={busy}/>
        </div>
        <div className="demo-request-field">
          <label htmlFor="demo-email">Work email</label>
          <AnimatedEmailInput id="demo-email" name="email" containerClassName="demo-request-email" autoComplete="email" placeholder="you@school.edu" maxLength={254} required disabled={busy}/>
        </div>
        <div className="demo-request-field">
          <label htmlFor="demo-notes">What would you like to see? <span>(Optional)</span></label>
          <textarea id="demo-notes" name="notes" rows={3} maxLength={600} disabled={busy}/>
        </div>
        <div hidden><label>Website <input name="website" autoComplete="off" tabIndex={-1}/></label></div>
        {error && <p role="alert" className="demo-request-error">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'Sending request…' : 'Request a demo'} <Icon name="arrow" size={17}/></button>
      </form>}
    </section>
  );
}
