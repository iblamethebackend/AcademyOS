import {redirect} from 'next/navigation';
import {Brand} from '@/components/brand';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import {getVerifiedAccountRoute} from '@/lib/supabase/account-onboarding';
import {pendingInviteCode} from '@/lib/supabase/invite-codes';
import {AccountHome} from '@/components/account-home';
import '@/components/account-home.css';

export const metadata={title:'Your workspace · AcademyOS',robots:{index:false,follow:false},referrer:'no-referrer' as const};

export default async function Page({searchParams}:{searchParams:Promise<{retry?:string}>}){
 if(!liveSupabase)redirect('/workspace');
 const code=await pendingInviteCode();
 const {retry}=await searchParams;
 const load=async()=>{
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error&&(error.name==='AuthRetryableFetchError'||(error.status??0)>=500))throw error;
  return getVerifiedAccountRoute(client,user,code);
 };
 const route=await load().catch(()=>null);
 if(!route||retry==='1')return <div className="account-home app-entry">
  <header className="account-home-header"><Brand href="/" compact/></header>
  <main className="account-home-main"><section>
   <h1>Your workspace is temporarily unavailable</h1>
   <p>We couldn’t check your school access. Try again in a moment.</p>
   <a className="button primary" href="/dashboard">Try again</a>
  </section></main>
 </div>;
 if(route.kind==='sign-in')redirect(await readPendingSignup()?'/signup':'/login');
 if(route.kind==='workspace')redirect('/auth/workspace');
 return <AccountHome route={route} invitationCode={code}/>;
}
