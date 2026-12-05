import {ClerkProvider} from '@clerk/nextjs';
import {auth} from '@clerk/nextjs/server';
import {notFound,redirect} from 'next/navigation';
import {ClerkAccountScreen,ClerkAccountSignOut} from '@/features/account/components/clerk-account-screen';
import {ClerkWorkspaceHandoff} from '@/features/account/components/clerk-workspace-handoff';
import {ClerkRecoverySignOut} from '@/features/account/components/clerk-recovery-sign-out';
import {Brand} from '@/shared/ui/brand';
import './handoff.css';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/features/account/server/clerk-account';
import {clerkSessionEndedStatus} from '@/features/account/lib/clerk-account-routes';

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
 const {status}=await searchParams;
 if(mode==='connected'&&status===clerkSessionEndedStatus)return <main className="clerk-handoff-shell">
  <Brand href="/" compact/>
  <section className="clerk-handoff" aria-labelledby="clerk-handoff-title">
   <h1 id="clerk-handoff-title">We couldn’t finish signing you in</h1>
   <p role="alert">Sign out to clear this session and return to sign-in.</p>
   <div className="clerk-handoff-actions">
    <ClerkProvider signInUrl={clerkAccount.signIn} signUpUrl={clerkAccount.signUp}>
     <ClerkRecoverySignOut/>
    </ClerkProvider>
   </div>
  </section>
 </main>;

 const {userId,sessionId}=await auth();
 if(mode==='connected'&&(!userId||!sessionId))redirect(clerkAccount.recover);
 if(!userId)redirect(clerkAccount.signIn);
 const error=status&&(Object.hasOwn(messages,status)?messages[status as keyof typeof messages]:messages.unavailable);

 if(mode==='connected'&&!error)return <ClerkWorkspaceHandoff/>;

 if(mode==='connected')return <main className="clerk-handoff-shell">
  <Brand href="/" compact/>
  <section className="clerk-handoff" aria-labelledby="clerk-handoff-title">
   <h1 id="clerk-handoff-title">We couldn’t open your account</h1>
   <p role="alert">{error}</p>
   <div className="clerk-handoff-actions">
    {(status==='unavailable'||!Object.hasOwn(messages,status??''))&&<a className="button primary" href={clerkAccount.complete}>Try again</a>}
    <ClerkAccountSignOut/>
   </div>
  </section>
 </main>;

 return <ClerkAccountScreen>
  <section className="clerk-preview-session">
   <h1>{error?'We couldn’t open your workspace':'You’re signed in'}</h1>
   {error?<p role="alert">{error}</p>:<p>Your Clerk test session is active. School access is disabled in this preview.</p>}
   <ClerkAccountSignOut/>
  </section>
 </ClerkAccountScreen>;
}
