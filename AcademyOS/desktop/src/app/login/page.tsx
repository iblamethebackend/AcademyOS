import {redirect} from 'next/navigation';
import {googleAuthEnabled,liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';
import {LoginScreen} from '@/components/login-screen';
import {ClerkLoginScreen} from '@/components/clerk-account-screen';
import {clerkAccountMode} from '@/lib/clerk-account';

import './login.css';
export const metadata={title:'Sign in · AcademyOS',description:'Your school day, beautifully connected. Sign in to your AcademyOS workspace.'};
export default async function Page({searchParams}:{searchParams:Promise<{next?:string;google?:string}>}){
 if(clerkAccountMode())return <ClerkLoginScreen entry/>;
 const {google}=await searchParams;
 const showGoogleError=googleAuthEnabled&&(google==='failed'||google==='no-access');
 if(liveSupabase&&!showGoogleError){
  let destination='';
  try{
   const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();
   if(user?.email_confirmed_at)destination=(await accountAccess(client,user.id,undefined,user.email))?.destination||'/dashboard';
  }catch{/* Keep sign-in available during a service interruption. */}
  if(destination)redirect(destination);
 }
 return <LoginScreen/>;
}
