import {redirect} from 'next/navigation';
import {Brand} from '@/components/brand';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';
import {readPendingSignup} from '@/lib/supabase/pending-signup';
import {accountOnboardingDestination} from '@/lib/supabase/account-onboarding';
import {hasFamilyAccess} from '@/lib/supabase/family-access';
import '@/components/account-home.css';

export const metadata={title:'Your workspace · AcademyOS'};

export default async function Page(){
 if(!liveSupabase)redirect('/workspace');

 let destination:string|undefined;
 try{
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error&&(error.name==='AuthRetryableFetchError'||(error.status??0)>=500))throw error;
  if(user?.email_confirmed_at){
   destination=(await accountAccess(client,user.id,undefined,user.email))?.destination;
   if(!destination)destination=await hasFamilyAccess(user)?'/family':accountOnboardingDestination(user);
  }
 }catch{
  return <div className="account-home app-entry">
   <header className="account-home-header"><Brand href="/" compact/></header>
   <main className="account-home-main">
    <section>
     <h1>Your workspace is temporarily unavailable</h1>
     <p>We couldn’t check your workspace access. Try again in a moment.</p>
     <a className="button primary" href="/dashboard">Try again</a>
    </section>
   </main>
  </div>;
 }
 if(destination)redirect(destination);
 redirect(await readPendingSignup()?'/signup':'/login');
}
