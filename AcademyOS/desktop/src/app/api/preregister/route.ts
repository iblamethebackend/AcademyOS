import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { preregistrationEmailConfig } from '@/lib/preregistration-email';
import { signupsPaused } from '@/lib/signup-availability';

const recipient = 'gaurav@gaurav-sharma.in';
const unavailable = 'Pre-registration is temporarily unavailable. Please try again later.';
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status });

function field(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export async function POST(request: NextRequest) {
  const host = request.headers.get('host');
  if (!host || request.headers.get('origin') !== `${request.nextUrl.protocol}//${host}`) {
    return reply({ error: 'Invalid request origin.' }, 403);
  }
  if (!signupsPaused) return reply({ error: 'School registration is now open.' }, 404);

  const config = preregistrationEmailConfig();
  if (!config) return reply({ error: unavailable }, 503);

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

  const text = ['New AcademyOS pre-registration', '', `Name: ${name}`, `School: ${school}`, `Work email: ${email}`].join('\n');
  const submission = createHash('sha256').update(text).digest('hex');
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `academyos-preregistration/${submission}`,
      },
      body: JSON.stringify({
        from: `AcademyOS <${config.from}>`,
        to: [recipient],
        reply_to: email,
        subject: 'New AcademyOS pre-registration',
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      console.error('Pre-registration email rejected', { status: response.status });
      return reply({ error: unavailable }, 503);
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: unavailable }, 503);
  }
}
