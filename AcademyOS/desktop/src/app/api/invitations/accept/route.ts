import type {NextRequest} from 'next/server';
import {staffDestination} from '@/features/account/lib/account-routing';
import {serverSupabase} from '@/server/supabase/server';
import {adminSupabase} from '@/server/supabase/admin';
import {invitationIdValid,invitationPasswordValid} from '@/features/people/lib/invitations';
import {hasGoogleIdentity,verifiedAccountEmail} from '@/features/account/server/account-onboarding';
import {clearInviteCode,hashInviteCode} from '@/features/people/server/invite-codes';
import {selectAccountWorkspace} from '@/server/auth/account-access';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import type {User} from '@supabase/supabase-js';
import {academicReply} from '@/server/http/reply';

type ServerClient = Awaited<ReturnType<typeof serverSupabase>>;

async function needsInvitationPassword(client: ServerClient,user: User) {
 if (clerkAccountMode()==='connected'||!user.invited_at||hasGoogleIdentity(user)) return false;
 const {data} = await client.auth.getClaims();
 return !data?.claims.amr?.some(entry => typeof entry === 'string' ? entry === 'password' : entry.method === 'password');
}

async function redeemVerifiedInvite(user:User,code?:string,invitation?:string,familyConsent=false) {
 const legacy=invitationIdValid(code);
 const {data,error}=await adminSupabase().rpc('academyos_redeem_invite',{
  p_user:user.id,p_hash:code&&!legacy?hashInviteCode(code):null,
  p_invite:legacy?code:invitation??null,p_legacy:legacy,p_family_consent:familyConsent,
 });
 if(error)throw error;
 if(data?.status==='locked')return academicReply({error:'Too many incorrect codes. Wait 15 minutes before trying again.',retryAt:data.retryAt},429);
 if(data?.status==='confirm-family')return academicReply({status:'confirm-family',school:data.school,role:data.role});
 if(data?.status==='pending-approval'){
  await clearInviteCode();
  return academicReply({status:'pending-approval'});
 }
 if(data?.status!=='accepted')return academicReply({error:'This invitation is invalid, expired, revoked, or already used. Ask your school for a new code.'},403);
 await clearInviteCode();
 if(data.kind==='family')return academicReply({accepted:true,destination:'/family'});
 const destination=staffDestination(data.role);
 await selectAccountWorkspace({kind:'staff',workspaceId:data.workspaceId,destination,role:data.role});
 return academicReply({accepted:true,destination});
}

export async function POST(request:NextRequest){
 const host=request.headers.get('host');
 if(!host||request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return academicReply({error:'Invalid request origin.'},403);
 try{
  const body=await request.json();
  if(!body||typeof body!=='object')return academicReply({error:'Invalid invitation request.'},400);
  if(clerkAccountMode()==='connected'&&body.action!=='accept-matching'&&body.action!=='join-code'){
   return academicReply({error:'Sign in with Clerk and use your school invitation code.'},410);
  }
  const client=await serverSupabase();
  if(body.action==='accept-matching'||body.action==='join-code'){
   const {data:{user}}=await client.auth.getUser();
   if(!user||!verifiedAccountEmail(user))return academicReply({error:'Sign in with a verified email to use a school invitation.'},401);
   if(body.action==='accept-matching'){
    if(!invitationIdValid(body.invitation))return academicReply({error:'Choose an available invitation.'},400);
    if(await needsInvitationPassword(client,user)){
     return academicReply({destination:'/invite/accept?invitation='+encodeURIComponent(body.invitation)});
    }
    return redeemVerifiedInvite(user,undefined,body.invitation,body.familyConsent===true);
   }
   const code=typeof body.code==='string'?body.code.trim().slice(0,64):'';
   return redeemVerifiedInvite(user,code||'invalid',undefined,body.familyConsent===true);
  }
  if(!invitationIdValid(body.invitation))return academicReply({error:'This invitation link is invalid. Ask your school for a new one.'},400);
  const admin=adminSupabase();
  const current=await client.auth.getUser();
  const {data:currentInvitation}=current.data.user?.email_confirmed_at&&current.data.user.email
   ?await admin.from('academyos_invitations').select('id').eq('id',body.invitation).eq('email',current.data.user.email.toLowerCase()).maybeSingle()
   :{data:null};
  if(body.action==='verify'&&body.tokenHash&&!currentInvitation){
   if(typeof body.tokenHash!=='string'||body.tokenHash.length>256||!['invite','email'].includes(body.type))return academicReply({error:'Invalid invitation link.'},400);
   const {error}=await client.auth.verifyOtp({token_hash:body.tokenHash,type:body.type});
   if(error)return academicReply({error:'This email link has expired or was already used. Ask your school to resend it, or sign in if you already set your password.'},410);
  }
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user||!verifiedAccountEmail(user))return academicReply({error:'Open the verification link in your invitation email.'},401);
  const existingAccount=!!currentInvitation&&!await needsInvitationPassword(client,user);
  const {data:invite}=await admin.from('academyos_invitations').select('*').eq('id',body.invitation).eq('email',user.email!.toLowerCase()).maybeSingle();
  if(!invite||invite.status==='revoked')return academicReply({error:'This invitation is not available for your account.'},403);
  if(invite.status==='accepted'&&invite.user_id===user.id){
   const destination=staffDestination(invite.role);
   await selectAccountWorkspace({kind:'staff',workspaceId:invite.workspace_id,destination,role:invite.role});
   return academicReply({accepted:true,destination});
  }
  if(Date.parse(invite.expires_at)<=Date.now())return academicReply({error:'This invitation has expired. Ask your school to resend it.'},410);
  const {data:workspace}=await admin.from('academyos_workspaces').select('school_name,configuration').eq('id',invite.workspace_id).single();
  const member=workspace?.configuration?.members?.find((m:{id:string;status:string;email:string})=>m.id===invite.member_id&&m.status==='Invited'&&m.email.toLowerCase()===invite.email);
  if(!member)return academicReply({error:'This invitation has been removed or revoked. Contact your school.'},403);
  if(body.action==='verify')return academicReply({name:invite.name,email:invite.email,school:workspace!.school_name,role:invite.role,existingAccount});
  if(body.action==='accept'){
   if(!invitationPasswordValid(body.password))return academicReply({error:'Use at least 8 characters, including a letter and a number.'},400);
   const {error:passwordError}=await client.auth.updateUser({password:body.password});
   if(passwordError&&passwordError.code!=='same_password')return academicReply({error:'The password could not be saved. Try a stronger password or reopen your invitation link.'},400);
  }else if(body.action!=='accept-existing'||!existingAccount){
   return academicReply({error:'Sign in with the email address on your invitation.'},403);
  }
  const {error:acceptError}=await admin.rpc('academyos_accept_invitation',{p_invitation:invite.id,p_user:user.id});
  if(acceptError)return academicReply({error:'Your membership could not be activated. Retry to finish joining your school.'},409);
  const destination=staffDestination(invite.role);
  await clearInviteCode();
  await selectAccountWorkspace({kind:'staff',workspaceId:invite.workspace_id,destination,role:invite.role});
  return academicReply({accepted:true,destination});
 }catch{return academicReply({error:'Unable to complete your invitation. Please try again.'},503)}
}
