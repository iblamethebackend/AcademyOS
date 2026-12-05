import 'server-only';
import type {SupabaseClient,User} from '@supabase/supabase-js';
import {accountRouting,staffDestination,type WorkspaceOption,type PendingSchoolInvite} from '@/features/account/lib/account-routing';
import {schoolAdminRole} from '@/features/people/lib/workspace-roles';
import {workspaceRoleOptions} from '@/server/auth/account-access';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {inviteCodeValid} from '@/features/people/lib/invite-code-format';
import {hashInviteCode} from '@/features/people/server/invite-codes';
import {lookupPlatformAdmin} from '@/features/admin/server/admin-lookup';

export function hasGoogleIdentity(user:User) {
 return user.app_metadata.provider==='google'||user.identities?.some(identity=>identity.provider==='google')===true;
}

export function verifiedAccountEmail(user:User|null) {
 if(!user?.email_confirmed_at||!user.email)return undefined;
 const email=user.email.toLowerCase();
 // Connected Clerk signs the primary address as verified before issuing a workspace session.
 if(user.app_metadata.academyos_clerk_user_id)return email;
 if(!hasGoogleIdentity(user))return email;
 const verifiedGoogle=user.identities?.some(identity=>identity.provider==='google'&&
  identity.identity_data?.email?.toLowerCase()===email&&identity.identity_data.email_verified===true);
 return verifiedGoogle?email:undefined;
}

type InviteRow={id:string;workspace_id:string;school_name:string;kind:'staff'|'family';role:string};

export async function getVerifiedAccountRoute(client:SupabaseClient,user:User|null,code?:string) {
 const email=verifiedAccountEmail(user);
 if(!user||!email)return accountRouting(false,[],[]);
 const admin=adminSupabase();
 const [owned,staff,family]=await Promise.all([
  client.from('academyos_workspaces').select('id,school_name').eq('owner_id',user.id),
  admin.from('academyos_invitations').select('workspace_id').eq('user_id',user.id).eq('email',email).eq('status','accepted'),
  readFamilyLinks(user),
 ]);
 if(owned.error||staff.error)throw owned.error??staff.error;
 const ids=[...new Set([...(owned.data??[]).map(w=>w.id),...(staff.data??[]).map(i=>i.workspace_id)])];
 const {data:schools,error}=ids.length
  ?await admin.from('academyos_workspaces').select('id,school_name').in('id',ids).order('school_name')
  :{data:[],error:null};
 if(error)throw error;
 const options:WorkspaceOption[]=(await Promise.all((schools??[]).map(async school=>{
  const roles=await workspaceRoleOptions(client,user.id,email,school.id);
  return [...new Set(roles)].map(role=>({
   workspaceId:school.id,school:school.school_name,role,
   destination:role===schoolAdminRole?'/workspace':staffDestination(role),
   kind:role===schoolAdminRole?'owner' as const:'staff' as const,
  }));
 }))).flat();
 for(const item of family) {
  const role=item.link.role==='guardian'?'Parent / guardian':'Student';
  if(item.link.accepted_at&&!options.some(option=>option.workspaceId===item.link.workspace_id&&option.role===role)){
   options.push({workspaceId:item.link.workspace_id,school:item.choice.school,role,destination:'/family',kind:'family'});
  }
 }
 // AcademyOS operators also get the platform console; one account can be both staff and operator.
 // A console outage must never block school sign-in, so lookup failures simply omit the option.
 const platform=await lookupPlatformAdmin(user.id,email).catch(()=>null);
 const operator:WorkspaceOption|null=platform?{workspaceId:'platform-console',school:'AcademyOS Console',role:'Platform admin',destination:'/admin',kind:'platform'}:null;
 if(options.length)return accountRouting(true,operator?[...options,operator]:options,[],code);
 if(operator&&!code)return accountRouting(true,[operator],[]);
 const {data,error:inviteError}=await admin.rpc('academyos_open_invites',{p_email:email,p_id:null});
 if(inviteError)throw inviteError;
 const invites:PendingSchoolInvite[]=(data as InviteRow[]).map(row=>({
  id:row.id,school:row.school_name,kind:row.kind,
  role:row.kind==='staff'?row.role:row.role==='guardian'?'Parent / guardian':'Student',
 }));
 if(code&&invites.length){
  const {data:target,error}=inviteCodeValid(code)
   ?await admin.from('academyos_invite_codes').select('id').eq('code_hash',hashInviteCode(code))
    .gt('expires_at',new Date().toISOString()).is('consumed_at',null).maybeSingle()
   :{data:{id:code},error:null};
  if(error)throw error;
  const matching=invites.find(invite=>invite.id===target?.id);
  if(matching)return {kind:'invitation',invites:[matching],confirmedCode:true} as const;
 }
 if(invites.length||code)return accountRouting(true,options,invites,code);
 const review=await admin.from('academyos_invite_review_requests').select('id').eq('account_id',user.id)
  .eq('requested_email',email).limit(1);
 if(review.error)throw review.error;
 return accountRouting(true,options,invites,code,!!review.data?.length);
}
