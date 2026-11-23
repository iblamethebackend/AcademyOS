import {redirect} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {LoginScreen} from '@/components/login-screen';
import {AccountHome} from '@/components/account-home';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {shouldMatchInvitation} from '@/lib/supabase/account-onboarding';
import '../../login/login.css';
export const metadata={title:'Join your school · AcademyOS'};
export default async function Page(){
 if(signupsPaused)redirect('/register-school');
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(user?.email_confirmed_at&&user.email)return <AccountHome email={user.email} autoMatch={shouldMatchInvitation(user)}/>;
 }
 return <LoginScreen variant="signup"/>;
}
