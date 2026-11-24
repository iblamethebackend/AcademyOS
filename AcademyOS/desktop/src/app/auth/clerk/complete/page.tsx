import {auth} from '@clerk/nextjs/server';
import {notFound,redirect} from 'next/navigation';
import {ClerkAccountScreen,ClerkAccountSignOut} from '@/components/clerk-account-screen';
import {ClerkWorkspaceHandoff} from '@/components/clerk-workspace-handoff';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/lib/clerk-account';

const messages={
 'verify-email':'Verify your primary email in Clerk, then try signing in again.',
 migration:'This email already belongs to a school account. Ask your administrator to link that account to Clerk.',
 paused:'New workspace accounts are temporarily paused. Check with your school administrator if you have an invitation.',
 'identity-changed':'The verified Clerk email differs from the email on your school account. Ask your administrator to update your access.',
 unavailable:'We couldn’t open your workspace. Try again in a moment.',
};

export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}) {
 const mode=clerkAccountMode();
 if(!mode||!clerkAccountConfigured())notFound();
 const {userId}=await auth();
 if(!userId)redirect(clerkAccount.signIn);
 const {status}=await searchParams;
 const error=status&&(Object.hasOwn(messages,status)?messages[status as keyof typeof messages]:messages.unavailable);

 return <ClerkAccountScreen>
  <section className="clerk-preview-session">
   <h1>{error?'We couldn’t open your workspace':mode==='preview'?'You’re signed in':'Opening your workspace'}</h1>
   {error ? <p role="alert">{error}</p> : <p>{mode==='preview'
    ?'Your Clerk test session is active. School access is disabled in this preview.'
    :'AcademyOS is checking your school account.'}</p>}
   {mode==='connected'&&!error ? <ClerkWorkspaceHandoff/> : <ClerkAccountSignOut/>}
   {status==='unavailable'&&<p><a className="text-button" href={clerkAccount.complete}>Try again</a></p>}
  </section>
 </ClerkAccountScreen>;
}
