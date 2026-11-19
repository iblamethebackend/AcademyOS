import {NextResponse,type NextRequest} from 'next/server';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/lib/supabase/server';
import {accountAccess} from '@/lib/supabase/account-access';

import {checkSessionActivity} from '@/lib/supabase/session-activity';

export async function GET(request:NextRequest){
 const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 try{
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();if(!user)return reply({error:'Sign in to continue.'},401);
  const activity=await checkSessionActivity(client,user);
  if(!activity.active){await client.auth.signOut({scope:'local'});return reply({code:'SESSION_INACTIVE',error:'Your session expired. Sign in again.'},401)}
  const slug=request.nextUrl.searchParams.get('school')?.trim().toLowerCase();
  const access=await accountAccess(client,user.id,slug);
  if(access){const store=await cookies();store.delete(access.kind==='owner'?'academyos-staff-workspace':'academyos-workspace');if(access.kind==='owner')store.delete('academyos-staff-view');store.set(access.kind==='owner'?'academyos-workspace':'academyos-staff-workspace',access.workspaceId,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800});return reply({destination:access.destination})}
  return slug?reply({error:'This account does not have active access to that school. Open your invitation email to finish joining.'},403):reply({destination:'/register-school'});
 }catch{return reply({error:'Unable to check your school access. Please try again.'},503)}
}
