import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {invitationTokenValid} from '@/features/people/lib/invite-code-format';
import {allowInviteLookup,clearInviteCode,permitsInvitedSignup,rememberInviteCode} from '@/features/people/server/invite-codes';
import {academicReply} from '@/server/http/reply';


export async function POST(request:NextRequest) {
 if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
 const body=await request.json().catch(()=>null);
 if(body?.code===''){
  await clearInviteCode();
  return academicReply({ok:true});
 }
 try {
  if(!await allowInviteLookup(request.headers,request.nextUrl.origin)){
   return academicReply({error:'Too many invite attempts. Wait 15 minutes and try again.'},429);
  }
  const code=typeof body?.code==='string'?body.code.trim():'';
  if(!invitationTokenValid(code)||!await permitsInvitedSignup(code)){
   return academicReply({error:'This invitation code is unavailable. Check it or ask your school for a new one.'},400);
  }
  await rememberInviteCode(code);
  return academicReply({ok:true});
 }catch{return academicReply({error:'Invite signup is temporarily unavailable. Try again shortly.'},503)}
}
