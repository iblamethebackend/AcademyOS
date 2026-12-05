import {InvitationAccept} from '@/features/account/components/invitation-accept';
import {MacStepper} from '@/shared/ui/mac-stepper';
import {EntryScene,EntryWindow} from '@/shared/ui/mac-entry';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';
import '@/features/account/styles/account-signup.css';
import './invitation.css';

const steps=['Verify email','Join school','Open workspace'];
export const metadata={title:'Join your school · AcademyOS',referrer:'no-referrer' as const,robots:{index:false,follow:false}};

export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string;code?:string}>}){
 const {invitation,code}=await searchParams;
 if(clerkAccountMode()!=='connected'&&!code)return <InvitationAccept/>;
 const token=code??invitation;
 const valid=invitationTokenValid(token);
 return <EntryScene className="invitation-page">
  <main className="mac-entry-stage" id="main">
   <EntryWindow title="Invitation" size="md">
    <section className="account-signup-form invitation-card" data-ui="mac" aria-labelledby="invitation-title">
     {valid&&<MacStepper steps={steps} current={0} label="Joining your school"/>}
     <div className="invitation-heading">
      <h1 id="invitation-title">{valid?'Join your school':'This invitation link is incomplete'}</h1>
      <p>{valid?'Sign in with the email address your school invited.':'Ask your school administrator for a new invitation link or code.'}</p>
     </div>
     <a className="account-signup-submit" href={valid?'/auth/invite?code='+encodeURIComponent(token):'/login'}>
      {valid?'Continue with invitation':'Back to sign in'}
     </a>
     {valid&&<p className="invitation-footer">Your school manages your role and workspace access.</p>}
    </section>
   </EntryWindow>
  </main>
 </EntryScene>;
}
