'use client';

import {SignUp} from '@clerk/nextjs';
import {usePathname} from 'next/navigation';
import {clerkAccount} from '@/lib/clerk-account-routes';
import {SignupInviteCode} from './signup-invite-code';

export function ClerkSignup({inviteCode}:{inviteCode?:string}) {
 const pathname=usePathname();
 return <>
  <SignUp routing="path" path={clerkAccount.signUp}/>
  {pathname===clerkAccount.signUp&&<SignupInviteCode initialCode={inviteCode}/>}
 </>;
}
