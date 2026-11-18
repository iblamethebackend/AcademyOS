import {NextResponse,type NextRequest} from 'next/server';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/lib/supabase/server';
import {staffAccount} from '@/lib/supabase/staff';
import {staffDestination} from '@/lib/account-routing';
export async function GET(request:NextRequest){
 const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 try{
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();if(!user)return reply({error:'Sign in to continue.'},401);
  const slug=request.nextUrl.searchParams.get('school')?.trim().toLowerCase();
  let query=client.from('academyos_workspaces').select('id').eq('owner_id',user.id).order('created_at').limit(1);if(slug)query=query.eq('slug',slug);
  const {data:owner,error}=await query.maybeSingle();if(error)throw error;
  const store=await cookies(),options={httpOnly:true,sameSite:'lax' as const,secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800};
  if(owner){store.set('academyos-workspace',owner.id,options);return reply({destination:'/workspace'})}
  const staff=await staffAccount(user.id,slug);
  if(staff){store.set('academyos-staff-workspace',staff.workspaceId,options);return reply({destination:staffDestination(staff.member.role)})}
  return slug?reply({error:'This account does not have active access to that school. Open your invitation email to finish joining.'},403):reply({destination:'/register-school'});
 }catch{return reply({error:'Unable to check your school access. Please try again.'},503)}
}
