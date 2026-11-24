import {redirect} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {InvitationAccept} from '@/components/invitation-accept';
import {Brand} from '@/components/brand';
import {clerkAccountMode} from '@/lib/clerk-account';
import {invitationIdValid} from '@/lib/invitations';
import './invitation.css';
import '@/app/clerk-preview/preview.css';
export const metadata={title:'Join your school · AcademyOS',referrer:'no-referrer' as const,robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string}>}){
 if(signupsPaused)redirect('/register-school');
 if(clerkAccountMode()!=='connected')return <InvitationAccept/>;
 const {invitation}=await searchParams;
 const valid=invitationIdValid(invitation);
 return <main className="clerk-preview">
  <Brand href="/" compact/>
  <section className="clerk-preview-session" aria-labelledby="invitation-title">

   <h1 id="invitation-title">{valid?'Your school is waiting.':'This invitation link is incomplete'}</h1>
   <p>{valid?'Continue with Clerk using the email address your school invited.':'Ask your school administrator for a new invitation link or code.'}</p>
   <a className="button primary" href={valid?'/auth/clerk/invitation?code='+encodeURIComponent(invitation):'/login'}>{valid?'Continue with Clerk':'Back to sign in'}</a>
 </section>
 </main>;
}
