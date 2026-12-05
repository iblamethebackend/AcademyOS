import type {NextRequest} from 'next/server';
import {academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
 const workspaceId=request.nextUrl.searchParams.get('workspaceId');
 if(!workspaceId||!workspaceIdPattern.test(workspaceId))return academicReply({error:'Choose a school workspace.'},400);
 try {
  const scope=await academicScope(workspaceId,'owner');
  if(scope.failure)return scope.failure;
  const {data,error}=await scope.admin.from('academyos_invite_review_requests').select('id,invite_id,requested_email')
   .eq('workspace_id',workspaceId).order('created_at',{ascending:false}).limit(50);
  if(error)throw error;
  const ids=[...new Set((data??[]).map(row=>row.invite_id))];
  if(!ids.length)return academicReply({requests:[]});
  const [staff,family]=await Promise.all([
   scope.admin.from('academyos_invitations').select('id,email,role').eq('workspace_id',workspaceId).in('id',ids),
   scope.admin.from('academyos_family_links').select('id,email,role').eq('workspace_id',workspaceId).in('id',ids),
  ]);
  if(staff.error||family.error)throw staff.error??family.error;
  const targets=new Map([...(staff.data??[]),...(family.data??[])].map(row=>[row.id,row]));
  return academicReply({requests:(data??[]).flatMap(row=>{
   const target=targets.get(row.invite_id);
   return target?[{id:row.id,email:row.requested_email,invitedEmail:target.email,role:target.role}]:[];
  })});
 }catch{return academicReply({error:'Invitation reviews are temporarily unavailable.'},503)}
}
