import {redirect} from 'next/navigation';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {LoginScreen} from '@/features/account/components/login-screen';

export const metadata={title:'Join your school · AcademyOS',description:'Join your school on AcademyOS with the invitation your school sent you.'};

export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string}>}){
 const {invitation}=await searchParams;
 if(invitationTokenValid(invitation))redirect('/auth/invite?code='+encodeURIComponent(invitation));
 // Connected accounts join from the account home, which also handles signed-out visitors.
 if(liveSupabase)redirect('/dashboard');
 // Local preview: show the invitation walkthrough instead of bouncing through /workspace to sign-in.
 return <LoginScreen variant="signup"/>;
}
