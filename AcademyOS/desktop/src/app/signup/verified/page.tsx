import {LoginScreen} from '@/features/account/components/login-screen';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {serverSupabase} from '@/server/supabase/server';
import {redirect} from 'next/navigation';
import {clerkAccountMode} from '@/features/account/server/clerk-account';

export const metadata={title:'Email verification · AcademyOS'};

export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}){
 if(clerkAccountMode())redirect('/login');
 const {status}=await searchParams;
 let verified=false;
 if(liveSupabase&&status!=='expired'){
  try{
   const client=await serverSupabase();
   const {data:{user}}=await client.auth.getUser();
   verified=!!user?.email_confirmed_at;
  }catch{/* Offer the recovery path if the session cannot be verified. */}
 }
 return <LoginScreen variant="signup-result" signupVerified={verified}/>;
}
