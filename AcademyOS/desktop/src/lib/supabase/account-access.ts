import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {staffAccount} from './staff';
import {staffDestination} from '@/lib/account-routing';
export async function accountAccess(client:SupabaseClient,userId:string,slug?:string){
 let query=client.from('academyos_workspaces').select('id').eq('owner_id',userId).order('created_at').limit(1);
 if(slug)query=query.eq('slug',slug);
 const {data:owner,error}=await query.maybeSingle();if(error)throw error;
 if(owner)return {workspaceId:owner.id as string,kind:'owner' as const,destination:'/workspace'};
 const staff=await staffAccount(userId,slug);
 return staff?{workspaceId:staff.workspaceId,kind:'staff' as const,destination:staffDestination(staff.member.role)}:null;
}
