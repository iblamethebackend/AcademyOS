import {redirect} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {LoginScreen} from '@/components/login-screen';
import {AccountHome} from '@/components/account-home';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {shouldMatchInvitation} from '@/lib/supabase/account-onboarding';
import {clerkAccountMode} from '@/lib/clerk-account';
import {invitationIdValid} from '@/lib/invitations';
import '../../login/login.css';
export const metadata={title:'Join your school · AcademyOS'};
export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string}>}){
 if(signupsPaused)redirect('/register-school');
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(user?.email_confirmed_at&&user.email){
   const requested=(await searchParams).invitation;
   const code=clerkAccountMode()==='connected'&&invitationIdValid(requested)?requested:undefined;
   return <AccountHome email={user.email} autoMatch={!code&&shouldMatchInvitation(user)} invitationCode={code}/>;
  }
 }
 if(clerkAccountMode())redirect('/signup');
 return <LoginScreen variant="signup"/>;
}
