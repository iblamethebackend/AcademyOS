import {NextResponse,type NextRequest} from 'next/server';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';
import {allowInviteLookup,permitsInvitedSignup,rememberInviteCode} from '@/features/people/server/invite-codes';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import {auth} from '@clerk/nextjs/server';
import {serverSupabase} from '@/server/supabase/server';

export async function GET(request:NextRequest) {
 const reply=(path:string)=>new NextResponse(null,{status:303,headers:{
  Location:path,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
 }});
 const code=request.nextUrl.searchParams.get('code');
 if(!invitationTokenValid(code))return reply('/signup');
 try{
  if(!await allowInviteLookup(request.headers,request.nextUrl.origin)||!await permitsInvitedSignup(code)){
   return reply('/signup?invite=unavailable');
  }
  await rememberInviteCode(code);
 }catch{return reply('/signup?invite=unavailable')}
 if(clerkAccountMode()==='connected')return reply((await auth()).userId?'/auth/clerk/complete':'/signup');
 const {data:{user}}=await (await serverSupabase()).auth.getUser();
 return reply(user?.email_confirmed_at?'/dashboard':'/signup');
}
