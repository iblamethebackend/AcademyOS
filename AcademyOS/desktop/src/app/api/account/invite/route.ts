import {NextResponse,type NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';
import {allowInviteLookup,clearInviteCode,permitsInvitedSignup,rememberInviteCode} from '@/features/people/server/invite-codes';

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:NextRequest) {
 if(!isSameOrigin(request))return reply({error:'Invalid request origin.'},403);
 const body=await request.json().catch(()=>null);
 if(body?.code===''){
  await clearInviteCode();
  return reply({ok:true});
 }
 try {
  if(!await allowInviteLookup(request.headers,request.nextUrl.origin)){
   return reply({error:'Too many invite attempts. Wait 15 minutes and try again.'},429);
  }
  const code=typeof body?.code==='string'?body.code.trim():'';
  if(!invitationTokenValid(code)||!await permitsInvitedSignup(code)){
   return reply({error:'This invitation code is unavailable. Check it or ask your school for a new one.'},400);
  }
  await rememberInviteCode(code);
  return reply({ok:true});
 }catch{return reply({error:'Invite signup is temporarily unavailable. Try again shortly.'},503)}
}
