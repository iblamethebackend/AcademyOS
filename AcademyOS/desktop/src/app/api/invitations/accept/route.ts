import {signupsPaused,signupPauseMessage} from '@/lib/signup-availability';
import {NextResponse,type NextRequest} from 'next/server';
import {staffDestination} from '@/lib/account-routing';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/lib/supabase/server';
import {adminSupabase} from '@/lib/supabase/admin';
import {invitationIdValid,invitationPasswordValid} from '@/lib/invitations';
import {hasGoogleIdentity} from '@/lib/supabase/account-onboarding';
import {accountAccess,selectAccountWorkspace} from '@/lib/supabase/account-access';
import {clerkAccountMode} from '@/lib/clerk-account';
import type {User} from '@supabase/supabase-js';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

type ServerClient = Awaited<ReturnType<typeof serverSupabase>>;

async function needsInvitationPassword(client: ServerClient,user: User) {
 if (clerkAccountMode()==='connected'||!user.invited_at||hasGoogleIdentity(user)) return false;
 const {data} = await client.auth.getClaims();
 return !data?.claims.amr?.some(entry => typeof entry === 'string' ? entry === 'password' : entry.method === 'password');
}

async function joinVerifiedEmployee(client: ServerClient,user: User,inviteCode?: string) {
 if(!user.email||!user.email_confirmed_at)return reply({error:'Sign in with the verified email address on your invitation.'},401);
 const admin=adminSupabase();
 const query=admin.from('academyos_invitations').select('id,workspace_id,role,status,expires_at').eq('email',user.email.toLowerCase());
 const {data,error}=inviteCode
  ?await query.eq('id',inviteCode).in('status',['pending','accepted']).limit(1)
  :await query.eq('status','pending').gt('expires_at',new Date().toISOString()).limit(2);
 if(error)throw error;
 if(!inviteCode&&data.length!==1){
  if(!data.length){
   const access=await accountAccess(client,user.id);
   if(access){
    await selectAccountWorkspace(access);
    return reply({accepted:true,destination:access.destination});
   }
  }
  return reply({requiresCode:true,multiple:data.length>1});
 }
 const invite=data[0];
 if(!invite)return reply({error:'Use an active invitation code issued to your verified email address.'},403);
 if(invite.status==='pending'&&Date.parse(invite.expires_at)<=Date.now())return reply({error:'This invitation has expired. Ask your school to resend it.'},410);
 if(invite.status==='pending'&&await needsInvitationPassword(client,user)){
  return reply({destination:'/invite/accept?invitation='+invite.id});
 }
 const {error:acceptError}=await admin.rpc('academyos_accept_invitation',{p_invitation:invite.id,p_user:user.id});
 if(acceptError)return reply({error:'This invitation is unavailable. Check the code or ask your school for a new one.'},409);
 const destination=staffDestination(invite.role);
 await selectAccountWorkspace({kind:'staff',workspaceId:invite.workspace_id,destination});
 return reply({accepted:true,destination});
}

export async function POST(request:NextRequest){
 const host=request.headers.get('host');
 if(!host||request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return reply({error:'Invalid request origin.'},403);
 if(signupsPaused)return reply({error:signupPauseMessage},403);
 try{
  const body=await request.json();
  if(!body||typeof body!=='object')return reply({error:'Invalid invitation request.'},400);
  if(clerkAccountMode()==='connected'&&body.action!=='join-matching'&&body.action!=='join-code'){
   return reply({error:'Sign in with Clerk and use your school invitation code.'},410);
  }
  const client=await serverSupabase();
  if(body.action==='join-matching'||body.action==='join-code'){
   const {data:{user}}=await client.auth.getUser();
   if(!user?.email_confirmed_at)return reply({error:'Sign in with the verified email address on your invitation.'},401);
   if(body.action==='join-matching')return await joinVerifiedEmployee(client,user);
   const code=typeof body.code==='string'?body.code.trim():'';
   if(!invitationIdValid(code))return reply({error:'Enter the full invitation code provided by your school.'},400);
   return await joinVerifiedEmployee(client,user,code);
  }
  if(!invitationIdValid(body.invitation))return reply({error:'This invitation link is invalid. Ask your school for a new one.'},400);
  const admin=adminSupabase();
  const current=await client.auth.getUser();
  const {data:currentInvitation}=current.data.user?.email_confirmed_at&&current.data.user.email
   ?await admin.from('academyos_invitations').select('id').eq('id',body.invitation).eq('email',current.data.user.email.toLowerCase()).maybeSingle()
   :{data:null};
  if(body.action==='verify'&&body.tokenHash&&!currentInvitation){
   if(typeof body.tokenHash!=='string'||body.tokenHash.length>256||!['invite','email'].includes(body.type))return reply({error:'Invalid invitation link.'},400);
   const {error}=await client.auth.verifyOtp({token_hash:body.tokenHash,type:body.type});
   if(error)return reply({error:'This email link has expired or was already used. Ask your school to resend it, or sign in if you already set your password.'},410);
  }
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user?.email_confirmed_at)return reply({error:'Open the verification link in your invitation email.'},401);
  const existingAccount=!!currentInvitation&&!await needsInvitationPassword(client,user);
  const {data:invite}=await admin.from('academyos_invitations').select('*').eq('id',body.invitation).eq('email',user.email!.toLowerCase()).maybeSingle();
  if(!invite||invite.status==='revoked')return reply({error:'This invitation is not available for your account.'},403);
  if(invite.status==='accepted'&&invite.user_id===user.id){(await cookies()).set('academyos-staff-workspace',invite.workspace_id,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800});return reply({accepted:true,destination:staffDestination(invite.role)});}
  if(Date.parse(invite.expires_at)<=Date.now())return reply({error:'This invitation has expired. Ask your school to resend it.'},410);
  const {data:workspace}=await admin.from('academyos_workspaces').select('school_name,configuration').eq('id',invite.workspace_id).single();
  const member=workspace?.configuration?.members?.find((m:{id:string;status:string;email:string})=>m.id===invite.member_id&&m.status==='Invited'&&m.email.toLowerCase()===invite.email);
  if(!member)return reply({error:'This invitation has been removed or revoked. Contact your school.'},403);
  if(body.action==='verify')return reply({name:invite.name,email:invite.email,school:workspace!.school_name,role:invite.role,existingAccount});
  if(body.action==='accept'){
   if(!invitationPasswordValid(body.password))return reply({error:'Use at least 8 characters, including a letter and a number.'},400);
   const {error:passwordError}=await client.auth.updateUser({password:body.password});
   if(passwordError&&passwordError.code!=='same_password')return reply({error:'The password could not be saved. Try a stronger password or reopen your invitation link.'},400);
  }else if(body.action!=='accept-existing'||!existingAccount){
   return reply({error:'Sign in with the email address on your invitation.'},403);
  }
  const {error:acceptError}=await admin.rpc('academyos_accept_invitation',{p_invitation:invite.id,p_user:user.id});
  if(acceptError)return reply({error:'Your membership could not be activated. Retry to finish joining your school.'},409);
  (await cookies()).set('academyos-staff-workspace',invite.workspace_id,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800});
  return reply({accepted:true,destination:staffDestination(invite.role)});
 }catch{return reply({error:'Unable to complete your invitation. Please try again.'},503)}
}
