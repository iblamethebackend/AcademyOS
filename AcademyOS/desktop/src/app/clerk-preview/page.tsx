import {SignOutButton} from '@clerk/nextjs';
import {auth} from '@clerk/nextjs/server';
import {notFound,redirect} from 'next/navigation';
import {clerkPreview,clerkPreviewEnabled} from '@/features/account/lib/clerk-preview';

export default async function Page() {
 if (!clerkPreviewEnabled()) notFound();
 const {userId} = await auth();
 if (!userId) redirect(clerkPreview.signIn);

 return <section className="clerk-preview-session" aria-labelledby="clerk-session-heading">
  <h1 id="clerk-session-heading">You’re signed in</h1>
  <p>AcademyOS verified your Clerk test session on the server. This preview account has no school workspace access.</p>
  <SignOutButton redirectUrl={clerkPreview.signIn}>
   <button type="button" className="button primary">Sign out</button>
  </SignOutButton>
 </section>;
}
