import {ClerkProvider, SignIn, SignOutButton} from '@clerk/nextjs';
import {auth} from '@clerk/nextjs/server';
import {shadcn} from '@clerk/ui/themes';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {cookies} from 'next/headers';
import {Brand} from '@/shared/ui/brand';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/features/account/server/clerk-account';
import {accountSignupsEnabled} from '@/features/account/lib/signup-availability';
import {ClerkSignup} from './clerk-signup';
import {SignupInviteCode} from './signup-invite-code';
import {pendingInviteCode,permitsInvitedSignup} from '@/features/people/server/invite-codes';
import {clerkWorkspaceCookie} from '@/server/auth/clerk-session';
import {LoginScreen} from './login-screen';
import {DemoSignOut} from './demo-session-gate';
import '@/app/clerk-preview/preview.css';
import '@/app/login/login.css';

function signupsAvailable(){return clerkAccountMode()==='preview'||accountSignupsEnabled}

export function ClerkAccountScreen({children,variant}: {children: React.ReactNode;variant?:'login'|'account-signup'}) {
 const contents=<div className="clerk-account-ui">
  {clerkAccountMode() === 'preview' && <p className="clerk-preview-label">Authentication preview · Use a test account</p>}
  {clerkAccountConfigured() ? <ClerkProvider dynamic appearance={{theme: shadcn}}
    signInUrl={clerkAccount.signIn} signUpUrl={clerkAccount.signUp}
    signInForceRedirectUrl={clerkAccount.complete} signUpForceRedirectUrl={clerkAccount.complete}
    afterSignOutUrl={clerkAccount.signIn}>
    {children}
   </ClerkProvider> : <section className="clerk-preview-session">
    <h1>Account access is temporarily unavailable</h1>
    <p>Try again in a moment.</p>
   </section>}
 </div>;
 if(variant)return <LoginScreen variant={variant} accountContent={contents}/>;
 return <main className="clerk-preview">
  <Brand href="/" compact/>
  {contents}
 </main>;
}

export async function ClerkLoginScreen({entry=false}:{entry?:boolean}) {
 if(entry&&clerkAccountConfigured()&&(await auth()).userId){
  // The dashboard guard verifies the workspace proof before it serves any account data.
  const hasWorkspaceProof=clerkAccountMode()==='connected'&&(await cookies()).has(clerkWorkspaceCookie);
  redirect(hasWorkspaceProof?'/dashboard':clerkAccount.complete);
 }
 return <ClerkAccountScreen variant="login">
  <SignIn routing="path" path={clerkAccount.signIn} />
 </ClerkAccountScreen>;
}

export async function ClerkSignupScreen({entry=false,inviteUnavailable=false}:{entry?:boolean;inviteUnavailable?:boolean}) {
 if(entry&&clerkAccountConfigured()&&(await auth()).userId)redirect(clerkAccount.complete);
 const code=clerkAccountMode()==='connected'?await pendingInviteCode():undefined;
 const allowed=signupsAvailable()||!!code&&await permitsInvitedSignup(code).catch(()=>false);
 return <ClerkAccountScreen variant="account-signup">
  {inviteUnavailable&&<p className="account-signup-error" role="alert">This invitation is unavailable. Ask your school for a new code.</p>}
  {allowed ? <ClerkSignup inviteCode={code}/> : <section className="clerk-preview-session">
   <h1>New account signups are paused</h1>
   <p>Already have an account? You can still sign in.</p>
   <SignupInviteCode/>
   <Link className="button primary" href={clerkAccount.signIn}>Sign in</Link>
  </section>}
 </ClerkAccountScreen>;
}

export function ClerkAccountSignOut() {
 if(clerkAccountMode()==='connected')return <DemoSignOut clerkManaged/>;
 return <SignOutButton redirectUrl={clerkAccount.signIn}>
  <button type="button" className="button">Sign out</button>
 </SignOutButton>;
}
