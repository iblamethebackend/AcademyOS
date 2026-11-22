import {redirect} from 'next/navigation';
import {LoginScreen} from '@/components/login-screen';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import '../login/login.css';
export const metadata={title:'Create your account · AcademyOS'};
export default async function Page(){
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(user||await readPendingSignup())redirect('/dashboard');
 }
 return <LoginScreen variant="account-signup"/>;
}
