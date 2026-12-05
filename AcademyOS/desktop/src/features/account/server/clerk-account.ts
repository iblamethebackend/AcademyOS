import 'server-only';
import {CLERK_ENABLED} from '@/features/account/lib/auth-providers';
export {clerkAccount} from '@/features/account/lib/clerk-account-routes';

export function clerkAccountMode() {
 if (!CLERK_ENABLED) return undefined;
 const mode = process.env.ACADEMYOS_CLERK_AUTH_MODE;
 return mode === 'preview' || mode === 'connected' ? mode : undefined;
}

export function clerkAccountConfigured() {
 if (!CLERK_ENABLED) return false;
 const publishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
 const secret = process.env.CLERK_SECRET_KEY;
 const testKeys=!!publishable?.startsWith('pk_test_')&&!!secret?.startsWith('sk_test_');
 if(clerkAccountMode()==='preview')return testKeys;
 return !!publishable?.startsWith('pk_live_')&&!!secret?.startsWith('sk_live_') ||
  process.env.VERCEL_ENV!=='production'&&testKeys;
}
