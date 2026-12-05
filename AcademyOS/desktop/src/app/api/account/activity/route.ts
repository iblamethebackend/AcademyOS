import {NextResponse,type NextRequest} from 'next/server';
import {serverSupabase} from '@/server/supabase/server';
import {checkSessionActivity} from '@/server/auth/session-activity';
import {isSameOrigin} from '@/server/http/request-origin';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function activity(touch:boolean){
 try{
  const client=await serverSupabase(),{data:{user},error}=await client.auth.getUser();
  if(error||!user)return reply({code:'SIGNED_OUT'},401);
  const result=await checkSessionActivity(client,user,touch);
  if(!result.active){await client.auth.signOut({scope:'local'});return reply({code:'SESSION_INACTIVE',error:'You have been signed out after three days of inactivity.'},401)}
  return reply(result);
 }catch{return reply({error:'Unable to check your session. Please retry.'},503)}
}
export function GET(){return activity(false)}
export function POST(request:NextRequest){if(!isSameOrigin(request))return reply({error:'Invalid request origin.'},403);return activity(true)}
