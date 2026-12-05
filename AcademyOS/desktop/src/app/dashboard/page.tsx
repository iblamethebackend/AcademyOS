import {redirect} from 'next/navigation';
import {EntryScene,EntryWindow} from '@/shared/ui/mac-entry';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {readPendingSignup} from '@/features/account/server/pending-signup';
import {getVerifiedAccountRoute} from '@/features/account/server/account-onboarding';
import {pendingInviteCode} from '@/features/people/server/invite-codes';
import {AccountHome} from '@/features/account/components/account-home';
import '@/features/account/styles/account-signup.css';
import '@/features/account/components/account-home.css';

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
 if(!route||retry==='1')return <EntryScene className="account-home">
  <main className="mac-entry-stage" id="main">
   <EntryWindow title="Your workspace" size="sm">
    <section className="account-signup-form account-join" data-ui="mac" aria-labelledby="workspace-unavailable-title">
     <h1 id="workspace-unavailable-title">Your workspace is temporarily unavailable</h1>
     <p className="account-join-intro">We couldn’t check your school access. Try again in a moment.</p>
     <a className="account-signup-submit account-home-retry" href="/dashboard">Try again</a>
    </section>
   </EntryWindow>
  </main>
 </EntryScene>;
 if(route.kind==='sign-in')redirect(await readPendingSignup()?'/signup':'/login');
 if(route.kind==='workspace')redirect('/auth/workspace');
 return <AccountHome route={route} invitationCode={code}/>;
}
