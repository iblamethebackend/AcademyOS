import 'server-only';
export {clerkAccount} from './clerk-account-routes';

export function clerkAccountMode() {
 const mode = process.env.ACADEMYOS_CLERK_AUTH_MODE;
 return mode === 'preview' || mode === 'connected' ? mode : undefined;
}

export function clerkAccountConfigured() {
 const publishable = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
 const secret = process.env.CLERK_SECRET_KEY;
 const testKeys=!!publishable?.startsWith('pk_test_')&&!!secret?.startsWith('sk_test_');
 if(clerkAccountMode()==='preview')return testKeys;
 return !!publishable?.startsWith('pk_live_')&&!!secret?.startsWith('sk_live_') ||
  process.env.VERCEL_ENV!=='production'&&testKeys;
}
