import {signupsPaused} from '@/lib/signup-availability';
import {preregistrationEmailConfig} from '@/lib/preregistration-email';
import {LoginScreen} from '@/components/login-screen';
import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import '../login/login.css';
import './registration.css';
export const metadata=signupsPaused
 ? {title:'Pre-register your school · AcademyOS',description:'School signups are temporarily paused. Register your interest in AcademyOS.'}
 : {title:'Register your school · AcademyOS',description:'Create your school owner preview and begin guided school setup.'};
export default async function Page(){
 if(!signupsPaused&&liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(!user?.email_confirmed_at)redirect(await readPendingSignup()?'/dashboard':'/signup');
 }
 return <LoginScreen variant={signupsPaused?"signup-paused":"register-school"} preregistrationAvailable={signupsPaused&&!!preregistrationEmailConfig()}/>;
}
