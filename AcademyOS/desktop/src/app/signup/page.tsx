import {redirect} from 'next/navigation';
import {LoginScreen} from '@/components/login-screen';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import {ClerkSignupScreen} from '@/components/clerk-account-screen';
import {clerkAccountMode} from '@/lib/clerk-account';
import '../login/login.css';
export const metadata={title:'Create your account · AcademyOS'};
export default async function Page({searchParams}:{searchParams:Promise<{verification?:string}>}){
 if(clerkAccountMode())return <ClerkSignupScreen entry/>;
 let pending:Awaited<ReturnType<typeof readPendingSignup>>=null;
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(user?.email_confirmed_at)redirect('/dashboard');
  pending=await readPendingSignup();
 }
 return <LoginScreen variant="account-signup" pendingSignupEmail={pending?.email} pendingSignupRole={pending?.role} expiredSignupLink={(await searchParams).verification==='expired'}/>;
}
