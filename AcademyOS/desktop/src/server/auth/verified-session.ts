import 'server-only';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

// The proxy verifies every protected request (JWT signature + an active, unrevoked session row, re-checked at least
// every 30 s per session). It then stamps the
// forwarded request with an HMAC over the exact session cookies it verified, so server code handling that same
// request can reuse a recently fetched Supabase user instead of calling Supabase Auth again.
// The header is stripped from incoming requests by the proxy and cannot be forged without the service key.
export const verifiedSessionHeader = 'x-academyos-verified-session';

type Cookie = {name:string;value:string};
const sessionCookie = /^sb-[a-z0-9]+-auth-token(?:\.\d+)?$/i;

export function sessionCookieDigest(cookies:readonly Cookie[]) {
  const parts = cookies.filter(cookie=>sessionCookie.test(cookie.name)).sort((a,b)=>a.name.localeCompare(b.name))
    .map(cookie=>cookie.name+'='+cookie.value);
  return parts.length ? createHash('sha256').update(parts.join(';')).digest('base64url') : undefined;
}

function proofKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key && key.length >= 20 ? key : undefined;
}

export function sessionProof(digest:string, userId:string) {
  const key = proofKey();
  return key ? createHmac('sha256',key).update('academyos-session|'+userId+'|'+digest).digest('base64url') : undefined;
}

export function validSessionProof(proof:string | null | undefined, digest:string | undefined, userId:string) {
  if (!proof || !digest) return false;
  const expected = sessionProof(digest,userId);
  if (!expected || expected.length !== proof.length) return false;
  return timingSafeEqual(Buffer.from(expected),Buffer.from(proof));
}
