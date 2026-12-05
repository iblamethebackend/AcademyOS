import type {NextRequest} from 'next/server';
import {serverSupabase} from '@/server/supabase/server';
import {accountAccess,selectAccountWorkspace} from '@/server/auth/account-access';
import {currentUser} from '@clerk/nextjs/server';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import {checkSessionActivity} from '@/server/auth/session-activity';
import {hasFamilyAccess} from '@/server/tenancy/family-access';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest){
 try{
  const client=await serverSupabase(),{data:{user}}=await client.auth.getUser();
  if(!user?.email_confirmed_at)return academicReply({error:'Sign in with a verified email to continue.'},401);
  const activity=await checkSessionActivity(client,user);
  if(!activity.active){await client.auth.signOut({scope:'local'});return academicReply({code:'SESSION_INACTIVE',error:'Your session expired. Sign in again.'},401)}
  const slug=request.nextUrl.searchParams.get('school')?.trim().toLowerCase();
  const access=await accountAccess(client,user.id,slug,user.email);
  if(access)await selectAccountWorkspace(access);
  if(slug)return access?academicReply({destination:access.destination}):academicReply({error:'This account does not have active access to that school. Open your invitation email to finish joining.'},403);

  const {full_name,name}=user.user_metadata??{};
  const fallbackName=typeof full_name==='string'&&full_name.trim()?full_name.trim():typeof name==='string'?name.trim():'';
  const profile={name:fallbackName,email:user.email??'',imageUrl:''};
  if(clerkAccountMode()==='connected'){
   const clerkUser=await currentUser().catch(()=>null);
   if(clerkUser&&clerkUser.id===user.app_metadata.academyos_clerk_user_id){
    profile.name=[clerkUser.firstName,clerkUser.lastName].filter(Boolean).join(' ')||profile.name;
    if(clerkUser.hasImage&&clerkUser.imageUrl.startsWith('https://'))profile.imageUrl=clerkUser.imageUrl;
   }
  }
  return academicReply({destination:access?.destination??(await hasFamilyAccess(user)?'/family':'/dashboard'),profile});
 }catch{return academicReply({error:'Unable to check your school access. Please try again.'},503)}
}
