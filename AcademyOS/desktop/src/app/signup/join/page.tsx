import {redirect} from 'next/navigation';
import {invitationTokenValid} from '@/lib/invite-code-format';

export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string}>}){
 const {invitation}=await searchParams;
 if(invitationTokenValid(invitation))redirect('/auth/invite?code='+encodeURIComponent(invitation));
 redirect('/dashboard');
}
