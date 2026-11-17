import {NextResponse,type NextRequest} from 'next/server';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/lib/supabase/server';
import {adminSupabase} from '@/lib/supabase/admin';
import {invitationDepartment} from '@/lib/invitation-department';
import {invitationSite} from '@/lib/invitations';
import {roles,type State} from '@/lib/model';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:NextRequest){
 if(request.headers.get('origin')!==request.nextUrl.origin)return reply({error:'Invalid request origin.'},403);
 try{
  const client=await serverSupabase();const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user?.email_confirmed_at)return reply({error:'Sign in with a verified school-owner account.'},401);
  const selected=(await cookies()).get('academyos-workspace')?.value;
  if(!selected)return reply({error:'Select your school workspace first.'},400);
  const {data:w,error}=await client.from('academyos_workspaces').select('id,owner_id,configuration,revision').eq('id',selected).eq('owner_id',user.id).single();
  if(error||!w)return reply({error:'Only the school owner can invite teammates.'},403);
  const body=await request.json(),state=w.configuration as State;
  const name=typeof body.name==='string'?body.name.trim():'',email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  if(name.length<2||name.length>70||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!roles.includes(body.role)||typeof body.departmentId!=='string')return reply({error:'Check the name, email, role and department.'},400);
  if(email===user.email?.toLowerCase())return reply({error:'You already own this school workspace.'},400);
  if(body.revision!==w.revision)return reply({error:'The workspace changed. Reload before sending the invitation.'},409);
  const assignment=invitationDepartment(state.departments||[],body.departmentId),admin=adminSupabase();
  const {data:invite,error:prepareError}=await admin.rpc('academyos_prepare_invitation',{p_owner:user.id,p_workspace:w.id,p_revision:w.revision,p_member:{id:crypto.randomUUID(),name,email,role:body.role,departmentId:assignment.departmentId},p_departments:assignment.departments});
  if(prepareError)return reply({error:prepareError.message},409);
  const redirectTo=invitationSite()+'/invite/accept?invitation='+invite.id;
  let {error:sendError}=await admin.auth.admin.inviteUserByEmail(email,{redirectTo});
  // Existing accounts receive a verified email link to the same acceptance flow.
  if(sendError?.code==='email_exists'||sendError?.code==='user_already_exists'){
   const result=await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirectTo}});sendError=result.error;
  }
  await admin.from('academyos_invitations').update({delivery_status:sendError?'failed':'sent'}).eq('id',invite.id);
  const {data:workspace}=await client.from('academyos_workspaces').select('id,slug,school_name,configuration,revision').eq('id',w.id).single();
  if(sendError)return reply({error:'The invitation email could not be sent. Check your email settings or wait a minute and resend.',workspace},502);
  return reply({ok:true,message:'Invitation email sent to '+email+'.',workspace});
 }catch{return reply({error:'Unable to send the invitation. Check that the invitation service is configured.'},503)}
}
