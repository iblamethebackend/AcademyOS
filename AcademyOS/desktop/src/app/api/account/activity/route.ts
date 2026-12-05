import type {NextRequest} from 'next/server';
import {serverSupabase} from '@/server/supabase/server';
import {checkSessionActivity} from '@/server/auth/session-activity';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/http/reply';
async function activity(touch:boolean){
 try{
  const client=await serverSupabase(),{data:{user},error}=await client.auth.getUser();
  if(error||!user)return academicReply({code:'SIGNED_OUT'},401);
  const result=await checkSessionActivity(client,user,touch);
  if(!result.active){await client.auth.signOut({scope:'local'});return academicReply({code:'SESSION_INACTIVE',error:'You have been signed out after three days of inactivity.'},401)}
  return academicReply(result);
 }catch{return academicReply({error:'Unable to check your session. Please retry.'},503)}
}
export function GET(){return activity(false)}
export function POST(request:NextRequest){if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);return activity(true)}
