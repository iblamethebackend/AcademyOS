export type SignupRole = 'school' | 'employee';

export type SignupVerification = {
 email: string;
 role: SignupRole;
 resendAt: number;
 sent?: boolean;
};

export const signupVerificationStorageKey = 'academyos.signup-verification';
export const signupVerifiedEvent = 'academyos.signup-verified';

export function readSignupVerification(email: string): SignupVerification {
 try {
  const saved = JSON.parse(sessionStorage.getItem(signupVerificationStorageKey) ?? 'null');
  if (saved?.email === email && Number.isFinite(saved.resendAt)) {
   return {email, role: saved.role === 'employee' ? 'employee' : 'school', resendAt: saved.resendAt};
  }
 } catch { /* The signed server cookie is enough to restore the pending signup. */ }
 return {email, role: 'school', resendAt: 0};
}

export function saveSignupVerification(verification: SignupVerification | null) {
 try {
  if (!verification) {
   sessionStorage.removeItem(signupVerificationStorageKey);
   return;
  }
  const {email, role, resendAt} = verification;
  sessionStorage.setItem(signupVerificationStorageKey, JSON.stringify({email, role, resendAt}));
 } catch { /* Verification also works when browser storage is unavailable. */ }
}

export async function requestSignupVerification(action: string, fields?: {email?: string; code?: string}) {
 const response = await fetch('/api/account/entry', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({action, ...fields}),
 });
 return {ok: response.ok, data: await response.json()};
}

export function notifySignupVerified() {
 try {
  const channel = new BroadcastChannel(signupVerifiedEvent);
  channel.postMessage('verified');
  channel.close();
 } catch {
  try { localStorage.setItem(signupVerifiedEvent, String(Date.now())); } catch { /* Polling remains available. */ }
 }
}
