import {ClerkProvider, SignIn, SignOutButton} from '@clerk/nextjs';
import {auth} from '@clerk/nextjs/server';
import {shadcn} from '@clerk/ui/themes';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {Brand} from './brand';
import {clerkAccount,clerkAccountConfigured,clerkAccountMode} from '@/lib/clerk-account';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {ClerkSignup} from './clerk-signup';
import {LoginScreen} from './login-screen';
import {DemoSignOut} from './demo-session-gate';
import '@/app/clerk-preview/preview.css';
import '@/app/login/login.css';

function signupsAvailable(){return clerkAccountMode()==='preview'||accountSignupsEnabled}

export function ClerkAccountScreen({children,variant}: {children: React.ReactNode;variant?:'login'|'account-signup'}) {
 const contents=<div className="clerk-account-ui">
  {clerkAccountMode() === 'preview' && <p className="clerk-preview-label">Authentication preview · Use a test account</p>}
  {clerkAccountConfigured() ? <ClerkProvider dynamic appearance={{theme: shadcn}}
    signInUrl={clerkAccount.signIn} signUpUrl={signupsAvailable() ? clerkAccount.signUp : undefined}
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
 if(entry&&clerkAccountConfigured()&&(await auth()).userId)redirect(clerkAccount.complete);
 return <ClerkAccountScreen variant="login">
  <SignIn routing="path" path={clerkAccount.signIn} appearance={signupsAvailable() ? undefined : {elements: {footerAction: {display: 'none'}}}}/>
 </ClerkAccountScreen>;
}

export async function ClerkSignupScreen({entry=false}:{entry?:boolean}) {
 if(entry&&clerkAccountConfigured()&&(await auth()).userId)redirect(clerkAccount.complete);
 return <ClerkAccountScreen variant="account-signup">
  {signupsAvailable() ? <ClerkSignup/> : <section className="clerk-preview-session">
   <h1>New account signups are paused</h1>
   <p>Already have an account? You can still sign in.</p>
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
