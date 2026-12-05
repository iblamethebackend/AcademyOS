import 'server-only';
import {createHmac} from 'node:crypto';
import {adminSupabase} from '@/server/supabase/admin';
import {supabaseConfig} from '@/shared/lib/supabase/config';

const emailOtpExpiry = Number(process.env.SIGNUP_EMAIL_OTP_EXPIRY_SECONDS ?? 3600);

function bucket(kind: 'email' | 'ip', value: string) {
 const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if (!key) throw new Error('Signup verification is unavailable.');
 return createHmac('sha256', key).update(`academyos:signup-verification:${kind}:${value}`).digest('hex');
}

type VerificationLimit = {
 status: 'allowed' | 'cooldown' | 'sending' | 'expired' | 'locked' | 'ok';
 retryAt?: string | null;
 stamp?: string | null;
 lastTry?: boolean;
};

export async function signupVerificationLimit(
 action: 'send' | 'sent' | 'failed' | 'attempt' | 'refund',
 email: string,
 options?: {source?: string; stamp?: string | null},
): Promise<VerificationLimit> {
 if (!Number.isInteger(emailOtpExpiry) || emailOtpExpiry < 1 || emailOtpExpiry > 86400) {
  throw new Error('Invalid signup OTP expiry.');
 }
 const {data, error} = await adminSupabase().rpc('academyos_signup_verification', {
  p_action: action,
  p_email_bucket: bucket('email', email),
  p_ip_bucket: options?.source ? bucket('ip', options.source) : null,
  p_stamp: options?.stamp ?? null,
  p_expiry_seconds: emailOtpExpiry,
 });
 if (error || !data) throw new Error('Signup verification limit is unavailable.');
 return data;
}

function isLoopback(host: string) {
 return ['localhost', '127.0.0.1', '[::1]'].includes(host);
}

export function signupMailAvailable(origin: string) {
 const site = new URL(origin);
 // The local Supabase CLI captures Auth mail in Mailpit; never use hosted SMTP from a local app.
 if (isLoopback(site.hostname)) return isLoopback(new URL(supabaseConfig().url).hostname);
 return process.env.NODE_ENV === 'production' && site.protocol === 'https:';
}
