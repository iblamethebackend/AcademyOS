import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { preregistrationEmailConfig } from '@/features/site/lib/preregistration-email';
import { demoInquiryRecipient, schoolInquiryRecipient } from '@/features/site/lib/school-inquiry-contact';
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status });

function field(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export async function submitSchoolInquiry(request: NextRequest, kind: 'preregistration' | 'demo', preregistrationOpen = true) {
  const demo = kind === 'demo';
  const subject = demo ? 'New AcademyOS school demo request' : 'New AcademyOS pre-registration';
  const unavailable = demo
    ? 'Demo requests are temporarily unavailable. Please try again later.'
    : 'Pre-registration is temporarily unavailable. Please try again later.';
  const host = request.headers.get('host');
  if (!host || request.headers.get('origin') !== `${request.nextUrl.protocol}//${host}`) {
    return reply({ error: 'Invalid request origin.' }, 403);
  }
  if (!demo && !preregistrationOpen) {
    return reply({ error: 'Pre-registration is closed.' }, 404);
  }

  const demoSender = demo ? process.env.DEMO_FROM_EMAIL?.trim() : undefined;
  const config = preregistrationEmailConfig(demoSender);
  if (!config) {
    console.error('School inquiry email is not configured', { kind });
    return reply({ error: unavailable }, 503);
  }

  let data: Record<string, unknown>;
  try {
    const payload = await request.text();
    if (payload.length > 4096) return reply({ error: 'The form is too long.' }, 413);
    const parsed: unknown = JSON.parse(payload);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    data = parsed as Record<string, unknown>;
  } catch {
    return reply({ error: 'Enter your name, school name and work email.' }, 400);
  }

  // Automated submissions often fill fields hidden from visitors.
  if (field(data.website)) return reply({ ok: true });

  const name = field(data.name);
  const school = field(data.school);
  const email = field(data.email).toLowerCase();
  if (!name || name.length > 100 || !school || school.length > 160 || /[\r\n]/.test(name + school)
    || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return reply({ error: 'Enter your name, school name and a valid work email.' }, 400);
  }

  const notes = demo ? field(data.notes) : '';
  if (notes.length > 600) return reply({ error: 'Keep your notes to 600 characters or fewer.' }, 400);

  const lines = [subject, '', `Name: ${name}`, `School: ${school}`, `Work email: ${email}`];
  if (notes) lines.push('', 'What they’d like to see:', notes);
  const text = lines.join('\n');
  const submission = createHash('sha256').update(demoSender ? `${demoSender}\n${text}` : text).digest('hex');
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `academyos-${kind}/${submission}`,
      },
      body: JSON.stringify({
        from: `AcademyOS <${config.from}>`,
        to: [demo ? demoInquiryRecipient : schoolInquiryRecipient],
        reply_to: email,
        subject,
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      console.error('School inquiry email rejected', { kind, status: response.status });
      return reply({ error: unavailable }, 503);
    }
    const receipt: unknown = await response.json();
    if (!receipt || typeof receipt !== 'object' || !('id' in receipt) || typeof receipt.id !== 'string' || !receipt.id) {
      console.error('School inquiry email returned no receipt', { kind });
      return reply({ error: unavailable }, 503);
    }
    return reply({ ok: true });
  } catch {
    console.error('School inquiry email could not be sent', { kind });
    return reply({ error: unavailable }, 503);
  }
}
