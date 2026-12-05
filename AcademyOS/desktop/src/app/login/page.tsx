import {redirect} from 'next/navigation';
import {googleAuthEnabled,liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {LoginScreen} from '@/features/account/components/login-screen';
import {ClerkLoginScreen} from '@/features/account/components/clerk-account-screen';
import {clerkAccountMode} from '@/features/account/server/clerk-account';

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
   if(user?.email_confirmed_at)destination='/dashboard';
  }catch{/* Keep sign-in available during a service interruption. */}
  if(destination)redirect(destination);
 }
 return <LoginScreen/>;
}
