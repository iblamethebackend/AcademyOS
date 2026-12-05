import 'server-only';
import {cookies} from 'next/headers';
import type {SupabaseClient} from '@supabase/supabase-js';
import {staffMembership} from '@/server/tenancy/staff';
import {staffDestination} from '@/features/account/lib/account-routing';
import {schoolAdminRole} from '@/features/people/lib/workspace-roles';

type AccountAccess = {workspaceId:string;kind:'owner'|'staff';destination:string;role?:string};
const activeRoleCookie='academyos-workspace-role';

export async function selectedStaffWorkspace(){
 const store=await cookies();
 return {
  workspaceId:store.get('academyos-staff-workspace')?.value??store.get('academyos-workspace')?.value,
  role:store.get(activeRoleCookie)?.value,
 };
}

export async function accountAccess(client:SupabaseClient,userId:string,slug?:string,email?:string):Promise<AccountAccess|null>{
 const store=await cookies();
 const selectedStaff=store.get('academyos-staff-workspace')?.value;
 const selectedOwner=store.get('academyos-workspace')?.value;
 const staffView=store.get('academyos-staff-view')?.value===userId;
 const preferredRole=store.get(activeRoleCookie)?.value;
 const asStaff=(membership:NonNullable<Awaited<ReturnType<typeof staffMembership>>>):AccountAccess=>({
  workspaceId:membership.workspace.id,kind:'staff',destination:staffDestination(membership.role),role:membership.role,
 });
 if(selectedStaff||staffView){
  const selected=await staffMembership(userId,slug,selectedStaff,{email,preferredRole});
  if(selected)return asStaff(selected);
  if(staffView&&selectedStaff){
   const current=await staffMembership(userId,slug);
   if(current)return asStaff(current);
  }
 }
 function owned(){
  let query=client.from('academyos_workspaces').select('id').eq('owner_id',userId);
  if(slug)query=query.eq('slug',slug);
  return query;
 }
 if(selectedOwner){
  const {data,error}=await owned().eq('id',selectedOwner).maybeSingle();
  if(error)throw error;
  if(data)return {workspaceId:data.id as string,kind:'owner' as const,destination:'/workspace'};
 }
 const {data:owner,error}=await owned().order('created_at').limit(1).maybeSingle();
 if(error)throw error;
 if(owner)return {workspaceId:owner.id as string,kind:'owner' as const,destination:'/workspace'};
 const staff=await staffMembership(userId,slug);
 return staff?asStaff(staff):null;
}

export async function workspaceRoleOptions(client:SupabaseClient,userId:string,email:string|undefined,workspaceId:string){
 const {data:owned,error}=await client.from('academyos_workspaces').select('id').eq('owner_id',userId).eq('id',workspaceId).maybeSingle();
 if(error)throw error;
 const staff=await staffMembership(userId,undefined,workspaceId,{email});
 return [...(owned?[schoolAdminRole]:[]),...(staff?.roles??[])];
}

export async function selectAccountWorkspace(access:AccountAccess) {
 const store=await cookies();
 const isOwner=access.kind==='owner';
 store.delete(isOwner?'academyos-staff-workspace':'academyos-workspace');
 if(isOwner)store.delete('academyos-staff-view');
 const options={
  httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800,
 } as const;
 store.set(isOwner?'academyos-workspace':'academyos-staff-workspace',access.workspaceId,options);
 if(!isOwner&&access.role)store.set(activeRoleCookie,access.role,options);
 else store.delete(activeRoleCookie);
}
