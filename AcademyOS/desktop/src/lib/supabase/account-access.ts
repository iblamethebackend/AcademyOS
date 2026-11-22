import 'server-only';
import {cookies} from 'next/headers';
import type {SupabaseClient} from '@supabase/supabase-js';
import {staffAccount} from './staff';
import {staffDestination} from '@/lib/account-routing';

export async function accountAccess(client:SupabaseClient,userId:string,slug?:string){
 const store=await cookies();
 const selectedStaff=store.get('academyos-staff-workspace')?.value;
 const selectedOwner=store.get('academyos-workspace')?.value;
 const staffView=store.get('academyos-staff-view')?.value===userId;
 const asStaff=(account:NonNullable<Awaited<ReturnType<typeof staffAccount>>>)=>({
  workspaceId:account.workspaceId,kind:'staff' as const,destination:staffDestination(account.member.role)
 });
 if(selectedStaff||staffView){
  const selected=await staffAccount(userId,slug,selectedStaff);
  if(selected)return asStaff(selected);
  if(staffView&&selectedStaff){
   const current=await staffAccount(userId,slug);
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
 const staff=await staffAccount(userId,slug);
 return staff?asStaff(staff):null;
}

export async function selectAccountWorkspace(access:NonNullable<Awaited<ReturnType<typeof accountAccess>>>) {
 const store=await cookies();
 const isOwner=access.kind==='owner';
 store.delete(isOwner?'academyos-staff-workspace':'academyos-workspace');
 if(isOwner)store.delete('academyos-staff-view');
 store.set(isOwner?'academyos-workspace':'academyos-staff-workspace',access.workspaceId,{
  httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800,
 });
}
