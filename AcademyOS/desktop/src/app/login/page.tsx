import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';
import {LoginScreen} from '@/components/login-screen';
import {safeDestination} from '@/lib/demo-auth';
import './login.css';
export const metadata={title:'Sign in · AcademyOS',description:'Your school day, beautifully connected. Sign in to your AcademyOS workspace.'};
export default async function Page({searchParams}:{searchParams:Promise<{next?:string}>}){const {next}=await searchParams;if(liveSupabase){let destination='';try{const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();if(user?.email_confirmed_at)destination=(await accountAccess(client,user.id))?.destination||'/register-school'}catch{/* Keep sign-in available during a service interruption. */}if(destination)redirect(destination)}return <LoginScreen destination={safeDestination(next)}/>}
