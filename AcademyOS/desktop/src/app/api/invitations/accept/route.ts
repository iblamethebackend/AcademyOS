import {signupsPaused,signupPauseMessage} from '@/lib/signup-availability';
import {NextResponse,type NextRequest} from 'next/server';
import {staffDestination} from '@/lib/account-routing';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/lib/supabase/server';
import {adminSupabase} from '@/lib/supabase/admin';
import {invitationIdValid,invitationPasswordValid} from '@/lib/invitations';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:NextRequest){
 const host=request.headers.get('host');
 if(!host||request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return reply({error:'Invalid request origin.'},403);
 if(signupsPaused)return reply({error:signupPauseMessage},403);
 try{
  const body=await request.json();if(!invitationIdValid(body.invitation))return reply({error:'This invitation link is invalid. Ask your school for a new one.'},400);
  const admin=adminSupabase(),client=await serverSupabase();
  const current=await client.auth.getUser();
  const {data:currentInvitation}=current.data.user?.email_confirmed_at&&current.data.user.email
   ?await admin.from('academyos_invitations').select('id').eq('id',body.invitation).eq('email',current.data.user.email.toLowerCase()).maybeSingle()
   :{data:null};
  const existingAccount=!!currentInvitation;
  if(body.action==='verify'&&body.tokenHash&&!existingAccount){
   if(typeof body.tokenHash!=='string'||body.tokenHash.length>256||!['invite','email'].includes(body.type))return reply({error:'Invalid invitation link.'},400);
   const {error}=await client.auth.verifyOtp({token_hash:body.tokenHash,type:body.type});
   if(error)return reply({error:'This email link has expired or was already used. Ask your school to resend it, or sign in if you already set your password.'},410);
  }
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user?.email_confirmed_at)return reply({error:'Open the verification link in your invitation email.'},401);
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
