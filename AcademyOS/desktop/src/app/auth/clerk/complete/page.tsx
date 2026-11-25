import {auth} from '@clerk/nextjs/server';
import {notFound,redirect} from 'next/navigation';
import {ClerkAccountScreen,ClerkAccountSignOut} from '@/components/clerk-account-screen';
import {ClerkWorkspaceHandoff} from '@/components/clerk-workspace-handoff';
import {RainbowLoader} from '@/components/ui/rainbow-loader';
import {CircleAlert} from 'lucide-react';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/lib/clerk-account';

const messages={
 'verify-email':'Verify your primary email in Clerk, then try signing in again.',
 migration:'This email already belongs to a school account. Ask your administrator to link that account to Clerk.',
 paused:'New workspace accounts are temporarily paused. Check with your school administrator if you have an invitation.',
 'identity-changed':'The verified Clerk email differs from the email on your school account. Ask your administrator to update your access.',
 unavailable:'Your sign-in couldn’t connect to AcademyOS. Try again in a moment.',
};

export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}) {
 const mode=clerkAccountMode();
 if(!mode||!clerkAccountConfigured())notFound();
 const {userId}=await auth();
 if(!userId)redirect(clerkAccount.signIn);
 const {status}=await searchParams;
 const error=status&&(Object.hasOwn(messages,status)?messages[status as keyof typeof messages]:messages.unavailable);

 if(mode==='connected')return <ClerkAccountScreen variant="login">
  <section className="clerk-handoff" aria-labelledby="clerk-handoff-title">
   <div className="clerk-handoff-mark">
    {error?<CircleAlert size={25} aria-hidden="true"/>:<RainbowLoader size="section"/>}
   </div>
   <h1 id="clerk-handoff-title">{error?'We couldn’t open your account':'Signing you in'}</h1>
   <p role={error?'alert':'status'}>{error||'One moment while we finish signing you in to AcademyOS.'}</p>
   {error?<div className="clerk-handoff-actions">
    {(status==='unavailable'||!Object.hasOwn(messages,status??''))&&<a className="button primary" href={clerkAccount.complete}>Try again</a>}
    <ClerkAccountSignOut/>
   </div>:<ClerkWorkspaceHandoff/>}
  </section>
 </ClerkAccountScreen>;

 return <ClerkAccountScreen>
  <section className="clerk-preview-session">
   <h1>{error?'We couldn’t open your workspace':'You’re signed in'}</h1>
   {error?<p role="alert">{error}</p>:<p>Your Clerk test session is active. School access is disabled in this preview.</p>}
   <ClerkAccountSignOut/>
  </section>
 </ClerkAccountScreen>;
}
