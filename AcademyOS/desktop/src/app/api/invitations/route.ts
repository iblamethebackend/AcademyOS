import type {NextRequest} from 'next/server';
import {cookies} from 'next/headers';
import {serverSupabase} from '@/server/supabase/server';
import {adminSupabase} from '@/server/supabase/admin';
import {invitationDepartment} from '@/features/people/lib/invitation-department';
import {invitationSite,InvitationConfigurationError} from '@/features/people/lib/invitations';
import {roles,type Member,type State} from '@/features/school-setup/lib/model';
import {assignInvitedTeacher} from '@/features/people/lib/teaching-invitation';
import {schoolAdminWorkspace} from '@/features/school-setup/lib/school-admin';
import {isSameOrigin} from '@/server/http/request-origin';
import {hashInviteCode,newInviteCode} from '@/features/people/server/invite-codes';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import {memberPhotoObjectPath} from '@/features/people/lib/member-photos';
import {tenantWriteCheck} from '@/features/admin/server/tenant-access';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';
// Read-only diagnostics for verified owners. Never return credentials or roster data.
export async function GET(){
 try{
  const client=await serverSupabase();
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user?.email_confirmed_at)return academicReply({error:'Sign in with a verified school-owner account.'},401);
  const {data:owned,error:ownerError}=await client.from('academyos_workspaces').select('id').eq('owner_id',user.id).limit(1).maybeSingle();
  if(ownerError||!owned)return academicReply({error:'Only a school owner can check invitation configuration.'},403);
  const site=invitationSite(),admin=adminSupabase();
  const {error,status}=await admin.from('academyos_invitations').select('id').limit(0);
  if(error){
   if(status===401||status===403||error.code==='42501')return academicReply({configured:false,code:'INVITATION_SERVER_KEY_REJECTED',error:'Supabase rejected the invitation server key. Use the service_role key from the same project as NEXT_PUBLIC_SUPABASE_URL, then redeploy Vercel Production.'},503);
   if(error.code==='PGRST205'||error.code==='42P01')return academicReply({configured:false,code:'INVITATION_SCHEMA_MISSING',error:'The invitation database setup is missing. Apply supabase/invitations.sql to this Supabase project.'},503);
   return academicReply({configured:false,code:'INVITATION_DATABASE_UNAVAILABLE',error:'The invitation database check failed. Check Supabase availability.'},503);
  }
  return academicReply({configured:true,site,message:'The private invitation key and database access work. No email was sent.'});
 }catch(error){
  if(error instanceof InvitationConfigurationError)return academicReply({configured:false,error:error.message,code:error.code},503);
  return academicReply({configured:false,code:'INVITATION_CHECK_UNAVAILABLE',error:'The server could not verify invitation configuration.'},503);
 }
}
export async function POST(request:NextRequest){
 if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
 let stage='authentication';
 try{
  const client=await serverSupabase();const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user?.email_confirmed_at)return academicReply({error:'Sign in with a verified school-owner account.'},401);
  const selected=(await cookies()).get('academyos-workspace')?.value;
  if(!selected)return academicReply({error:'Select your school workspace first.'},400);
  const admin=adminSupabase();
  const {data:w,error}=await admin.from('academyos_workspaces').select('id,owner_id,configuration,revision').eq('id',selected).eq('owner_id',user.id).single();
  if(error||!w)return academicReply({error:'Only the school owner can invite teammates.'},403);
  const body=await request.json().catch(()=>null),state=w.configuration as State;
  if(!body||typeof body!=='object'||Array.isArray(body))return academicReply({error:'Check the invitation details and try again.'},400);
  if(body.workspaceId!==selected)return academicReply({error:'Your selected school changed. Reload this workspace before sending an invitation.'},409);
  const name=typeof body.name==='string'?body.name.trim():'',email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  if(name.length<2||name.length>70||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!roles.includes(body.role)||typeof body.departmentId!=='string')return academicReply({error:'Check the name, email, role and department.'},400);
  if(email===user.email?.toLowerCase())return academicReply({error:'You already own this school workspace.'},400);
  if(body.revision!==w.revision)return academicReply({error:'The workspace changed. Reload before sending the invitation.'},409);
  let assignment:ReturnType<typeof invitationDepartment>;
  try{assignment=invitationDepartment(state.departments||[],body.departmentId)}catch{return academicReply({error:'Choose an available school department and try again.'},400)}
  const existing=state.members.find(member=>member.email.toLowerCase()===email);
  if(existing?.status==='Active')return academicReply({error:'This person is already active.'},409);
  // A new teammate takes a staff seat on the school's plan.
  const blocked=await tenantWriteCheck(w.id,{staff:state.members.length},{staff:state.members.length+(existing?0:1)});
  if(blocked)return academicReply({error:blocked.error,code:blocked.code},blocked.status);
  if(body.memberId!==undefined&&(typeof body.memberId!=='string'||
    (!existing&&!workspaceIdPattern.test(body.memberId))))return academicReply({error:'Check the invited member and try again.'},400);
  const memberId=existing?.id??body.memberId??crypto.randomUUID();
  if(!existing&&state.members.some(member=>member.id===memberId))return academicReply({error:'This member record already exists. Reload before inviting.'},409);
  const photo=body.photo===undefined?existing?.photo:body.photo;
  if(photo!==undefined&&!memberPhotoObjectPath(photo,w.id,memberId))return academicReply({error:'Choose a valid passport photo uploaded for this teammate in this school.'},400);
  const member:Member={id:memberId,name,email,role:body.role,departmentId:assignment.departmentId,status:'Invited',...(photo?{photo}:{})};
  let teaching:ReturnType<typeof assignInvitedTeacher>;
  try{teaching=assignInvitedTeacher(state,member,body.teaching)}
  catch(error){return academicReply({error:error instanceof Error?error.message:'Check the teaching assignments and try again.'},400)}
  stage='configuration';
  const site=invitationSite();
  stage='prepare';
  const inviteCode=newInviteCode();
  const {data:invite,error:prepareError}=await admin.rpc('academyos_issue_staff_code',{
   p_owner:user.id,p_workspace:w.id,p_revision:w.revision,p_member:member,p_departments:assignment.departments,
   p_campuses:teaching?.campuses??null,p_classes:teaching?.classes??null,p_hash:hashInviteCode(inviteCode),
  });
  if(teaching&&prepareError?.code==='PGRST202')return academicReply({error:'Teaching assignments are temporarily unavailable. You can send the invitation without assignments and add them under Classes & rosters.'},503);
  if(prepareError)return academicReply({error:prepareError.message},409);
  const redirectTo=site+'/invite/accept?invitation='+invite.id+
   (clerkAccountMode()==='connected'?'&code='+inviteCode:'');
  stage='email';
  let {error:sendError}=await admin.auth.admin.inviteUserByEmail(email,{redirectTo});
  // Existing accounts receive a verified email link to the same acceptance flow.
  if(sendError?.code==='email_exists'||sendError?.code==='user_already_exists'){
   const result=await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirectTo}});sendError=result.error;
  }
  await admin.from('academyos_invitations').update({delivery_status:sendError?'failed':'sent'}).eq('id',invite.id);
  const {data:updated}=await admin.from('academyos_workspaces').select('id,slug,school_name,configuration,revision')
   .eq('id',w.id).eq('owner_id',user.id).single();
  const workspace=updated?schoolAdminWorkspace(updated,user.email):undefined;
  if(sendError)return academicReply({error:'The invitation email could not be sent. You can share the invitation code directly.',workspace,inviteCode},502);
  return academicReply({ok:true,message:'Invitation email sent to '+email+'.',workspace,inviteCode});
 }catch(error){
  if(error instanceof InvitationConfigurationError)return academicReply({error:error.message,code:error.code},503);
  // Never log credentials, recipient addresses, verification links, or raw provider errors.
  console.error('Invitation request failed',{stage,errorType:error instanceof Error?error.name:'UnknownError'});
  return academicReply({error:'The invitation service could not complete this request. Please retry. If it continues, check the Vercel function logs.',code:'INVITATION_SERVICE_UNAVAILABLE'},503);
 }
}
