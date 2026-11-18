import 'server-only';
import {adminSupabase} from './admin';
import type {State} from '@/lib/model';
export async function staffAccount(userId:string,slug?:string,workspaceId?:string){
 const admin=adminSupabase();
 const {data:invitations,error}=await admin.from('academyos_invitations').select('workspace_id,member_id,email').eq('user_id',userId).eq('status','accepted').order('accepted_at',{ascending:false});
 if(error)throw new Error('Unable to load school membership.');
 if(!invitations?.length)return null;
 const ids=invitations.map(i=>i.workspace_id);
 let query=admin.from('academyos_workspaces').select('id,slug,school_name,configuration').in('id',ids);
 if(slug)query=query.eq('slug',slug);if(workspaceId)query=query.eq('id',workspaceId);
 const {data:workspaces,error:workspaceError}=await query;
 if(workspaceError)throw new Error('Unable to load your school.');
 for(const invite of invitations){
  const w=workspaces?.find(item=>item.id===invite.workspace_id);if(!w)continue;
  const state=w.configuration as State,member=state.members.find(m=>m.id===invite.member_id&&m.status==='Active'&&m.email.toLowerCase()===invite.email);if(!member)continue;
  return {workspaceId:w.id,school:w.school_name,slug:w.slug,member:{name:member.name,email:member.email,role:member.role},department:state.departments?.find(d=>d.id===member.departmentId)?.name||'Not assigned',academicYear:state.academic.name,campuses:state.campuses.filter(c=>c.staffIds?.includes(member.id)||c.inChargeId===member.id).map(c=>({name:c.name,city:c.city})),tasks:(state.staffTasks||[]).filter(t=>t.memberId===member.id).map(t=>({id:t.id,title:t.title,description:t.description,dueDate:t.dueDate,status:t.status}))};
 }
 return null;
}

export type StaffAccount=NonNullable<Awaited<ReturnType<typeof staffAccount>>>;
