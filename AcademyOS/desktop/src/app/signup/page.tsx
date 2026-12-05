import {redirect} from 'next/navigation';
import {LoginScreen} from '@/features/account/components/login-screen';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {readPendingSignup} from '@/features/account/server/pending-signup';
import {ClerkSignupScreen} from '@/features/account/components/clerk-account-screen';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import {accountSignupsEnabled} from '@/features/account/lib/signup-availability';
import {pendingInviteCode,permitsInvitedSignup} from '@/features/people/server/invite-codes';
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
