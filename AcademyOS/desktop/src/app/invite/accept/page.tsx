import {InvitationAccept} from '@/components/invitation-accept';
import {Brand} from '@/components/brand';
import {MacStepper} from '@/components/ui/mac-stepper';
import {clerkAccountMode} from '@/lib/clerk-account';
import {invitationTokenValid} from '@/lib/invite-code-format';
import './invitation.css';

const steps=['Verify email','Join school','Open workspace'];
export const metadata={title:'Join your school · AcademyOS',referrer:'no-referrer' as const,robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string;code?:string}>}){
 const {invitation,code}=await searchParams;
 if(clerkAccountMode()!=='connected'&&!code)return <InvitationAccept/>;
 const token=code??invitation;
 const valid=invitationTokenValid(token);
 return <main className="invitation-entry app-entry">
  <header className="invitation-entry-header"><Brand href="/" compact/></header>
  <section className="invitation-entry-card" aria-labelledby="invitation-title">
   {valid&&<MacStepper steps={steps} current={0} label="Joining your school"/>}
   <h1 id="invitation-title">{valid?'Join your school':'This invitation link is incomplete'}</h1>
   <p>{valid?'Sign in with the email address your school invited.':'Ask your school administrator for a new invitation link or code.'}</p>
   <a className="button primary" href={valid?'/auth/invite?code='+encodeURIComponent(token):'/login'}>
    {valid?'Continue with invitation':'Back to sign in'}
   </a>
   {valid&&<p className="invitation-entry-note">Your school manages your role and workspace access.</p>}
  </section>
 </main>;
}
