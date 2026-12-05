import {NextResponse} from 'next/server';
import {serverSupabase} from '@/lib/supabase/server';
import {getVerifiedAccountRoute} from '@/lib/supabase/account-onboarding';
import {selectAccountWorkspace} from '@/lib/supabase/account-access';
import {pendingInviteCode} from '@/lib/supabase/invite-codes';

export async function GET() {
 const reply=(path:string)=>new NextResponse(null,{status:303,headers:{Location:path,'Cache-Control':'private, no-store'}});
 try{
  const client=await serverSupabase();
  const {data:{user}}=await client.auth.getUser();
  const route=await getVerifiedAccountRoute(client,user,await pendingInviteCode());
  if(route.kind==='sign-in')return reply('/login');
  if(route.kind!=='workspace')return reply('/dashboard');
  if(route.option.kind==='platform')return reply('/admin');
  if(route.option.kind!=='family')await selectAccountWorkspace({...route.option,kind:route.option.kind});
  return reply(route.option.destination);
 }catch{return reply('/dashboard?retry=1')}
}
