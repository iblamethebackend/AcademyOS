'use client';

import {SignUp} from '@clerk/nextjs';
import {useState} from 'react';
import {usePathname} from 'next/navigation';
import {clerkAccount} from '@/lib/clerk-account-routes';
import type {SignupRole} from '@/lib/account-routing';

export function ClerkSignup() {
 const [intent,setIntent]=useState<SignupRole>('school');
 const pathname=usePathname();
 return <>
  {pathname===clerkAccount.signUp&&<fieldset className="clerk-signup-intent">
   <legend>Sign up as</legend>
   <label><input type="radio" name="clerk-signup-intent" checked={intent==='school'} onChange={()=>setIntent('school')}/> School</label>
   <label><input type="radio" name="clerk-signup-intent" checked={intent==='employee'} onChange={()=>setIntent('employee')}/> Employee</label>
   <label><input type="radio" name="clerk-signup-intent" checked={intent==='family'} onChange={()=>setIntent('family')}/> Family</label>
  </fieldset>}
  <SignUp routing="path" path={clerkAccount.signUp} unsafeMetadata={{academyosSignupIntent:intent}}/>
 </>;
}
