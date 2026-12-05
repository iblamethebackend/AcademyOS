import 'server-only';
import {schoolAdminWorkspace,type StoredWorkspaceConfiguration} from '@/features/school-setup/lib/school-admin';
import type {CloudWorkspace} from '@/features/school-setup/lib/cloud-workspace';
import {adminSupabase} from '@/server/supabase/admin';

/**
 * The School Admin view of a school the user owns, as returned by GET /api/workspace. The owner layout passes it
 * to the client so the workspace renders without a second round trip. Returns null when unavailable.
 */
export async function ownerWorkspaceSnapshot(userId:string,email:string|undefined,workspaceId:string):Promise<CloudWorkspace|null>{
 const admin=adminSupabase();
 const {data,error}=await admin.from('academyos_workspaces').select('id,slug,school_name,configuration,revision')
  .eq('owner_id',userId).eq('id',workspaceId).maybeSingle();
 if(error||!data)return null;
 const workspace=schoolAdminWorkspace(data as typeof data&{configuration:StoredWorkspaceConfiguration},email);
 if((data.configuration as StoredWorkspaceConfiguration).departments?.some((department:{templateId?:string})=>department.templateId==='custom')){
  const {data:locks,error:lockError}=await admin.rpc('academyos_custom_department_locks',{p_workspace:data.id,p_actor:userId});
  if(lockError&&lockError.code!=='PGRST202')return null;
  if(Array.isArray(locks))workspace.lockedDepartmentIds=[...new Set([...workspace.lockedDepartmentIds,...locks])];
 }
 return workspace as unknown as CloudWorkspace;
}
