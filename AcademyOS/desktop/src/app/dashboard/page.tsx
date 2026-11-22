import {redirect} from 'next/navigation';
import {AccountHome} from '@/components/account-home';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';
import {readPendingSignup} from '@/lib/supabase/pending-signup';

export const metadata={title:'Your workspace · AcademyOS'};

export default async function Page({searchParams}:{searchParams:Promise<{confirmation?:string}>}){
 if(!liveSupabase)redirect('/workspace');
 const client=await serverSupabase();
 const {data:{user}}=await client.auth.getUser();
 if(user?.email_confirmed_at){
  const access=await accountAccess(client,user.id);
  if(access)redirect(access.destination);
  return <AccountHome email={user.email||''} verified/>;
 }
 const email=await readPendingSignup();
 if(!email)redirect('/login');
 return <AccountHome email={email} verified={false} expired={(await searchParams).confirmation==='expired'}/>;
}
