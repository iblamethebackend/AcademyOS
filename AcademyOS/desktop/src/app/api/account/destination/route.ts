import {NextResponse,type NextRequest} from 'next/server';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess,selectAccountWorkspace} from '@/lib/supabase/account-access';
import {readPendingSignup} from '@/lib/supabase/pending-signup';

import {checkSessionActivity} from '@/lib/supabase/session-activity';

export async function GET(request:NextRequest){
 const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 try{
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();
  if(!user)return await readPendingSignup()?reply({destination:'/dashboard'}):reply({error:'Sign in to continue.'},401);
  const activity=await checkSessionActivity(client,user);
  if(!activity.active){await client.auth.signOut({scope:'local'});return reply({code:'SESSION_INACTIVE',error:'Your session expired. Sign in again.'},401)}
  const slug=request.nextUrl.searchParams.get('school')?.trim().toLowerCase();
  const access=await accountAccess(client,user.id,slug);
  if(access){await selectAccountWorkspace(access);return reply({destination:access.destination})}
  return slug?reply({error:'This account does not have active access to that school. Open your invitation email to finish joining.'},403):reply({destination:'/dashboard'});
 }catch{return reply({error:'Unable to check your school access. Please try again.'},503)}
}
