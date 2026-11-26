import {redirect} from 'next/navigation';
import {LoginScreen} from '@/components/login-screen';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import {ClerkSignupScreen} from '@/components/clerk-account-screen';
import {clerkAccountMode} from '@/lib/clerk-account';
import {accountSignupsEnabled} from '@/lib/signup-availability';
import {pendingInviteCode,permitsInvitedSignup} from '@/lib/supabase/invite-codes';
import '../login/login.css';
export const metadata={title:'Create your account · AcademyOS'};
export default async function Page({searchParams}:{searchParams:Promise<{verification?:string;invite?:string}>}){
 const params=await searchParams;
 if(clerkAccountMode())return <ClerkSignupScreen entry inviteUnavailable={params.invite==='unavailable'}/>;
 let pending:Awaited<ReturnType<typeof readPendingSignup>>=null;
 if(liveSupabase){
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  if(user?.email_confirmed_at)redirect('/dashboard');
  pending=await readPendingSignup();
 }
 const inviteCode=await pendingInviteCode();
 const signupBlocked=!accountSignupsEnabled&&(!inviteCode||!await permitsInvitedSignup(inviteCode).catch(()=>false));
 return <LoginScreen variant="account-signup" pendingSignupEmail={pending?.email} signupBlocked={signupBlocked} inviteCode={inviteCode} inviteUnavailable={params.invite==='unavailable'} expiredSignupLink={params.verification==='expired'}/>;
}
