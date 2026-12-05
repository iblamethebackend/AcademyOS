'use client';

import {useClerk} from '@clerk/nextjs';
import {DemoSignOut} from './demo-session-gate';

export function ClerkRecoverySignOut() {
 const clerk=useClerk();

 async function endClerkClientSession() {
  if (!clerk.loaded) return;
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try {
   // Let AcademyOS clear its workspace session before navigating back to sign-in.
   await Promise.race([
    clerk.signOut(()=>{}),
    new Promise<void>(resolve=>{timeout=setTimeout(resolve,4000)}),
   ]);
  } finally {
   clearTimeout(timeout);
  }
 }

 return <DemoSignOut clerkManaged endClerkClientSession={endClerkClientSession}/>;
}
