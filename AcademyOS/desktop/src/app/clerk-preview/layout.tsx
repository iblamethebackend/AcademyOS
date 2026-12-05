import {ClerkProvider} from '@clerk/nextjs';
import {shadcn} from '@clerk/ui/themes';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {Brand} from '@/shared/ui/brand';
import {clerkPreview,clerkPreviewEnabled} from '@/features/account/lib/clerk-preview';
import './preview.css';

export const metadata: Metadata = {
 title: 'Clerk authentication preview · AcademyOS',
 robots: {index: false, follow: false},
};

export default function Layout({children}: {children: React.ReactNode}) {
 if (!clerkPreviewEnabled()) notFound();

 return <ClerkProvider
  dynamic
  appearance={{theme: shadcn}}
  signInUrl={clerkPreview.signIn}
  signUpUrl={clerkPreview.signUp}
  signInForceRedirectUrl={clerkPreview.home}
  signUpForceRedirectUrl={clerkPreview.home}
  afterSignOutUrl={clerkPreview.signIn}
 >
  <main className="clerk-preview">
   <Brand href="/" compact/>
   <div className="clerk-preview-content">
    <p className="clerk-preview-label">Authentication preview · Use a test account</p>
    {children}
   </div>
  </main>
 </ClerkProvider>;
}
