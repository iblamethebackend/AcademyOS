import 'server-only';
import type {AdmissionSiblingStatus} from '@/features/admissions/lib/admission-sibling-priority';
import {adminSupabase} from '@/server/supabase/admin';

export async function admissionSiblingFlags(workspaceId:string,admissions:string[]) {
  if (!admissions.length) return new Map<string,AdmissionSiblingStatus>();
  const {data,error} = await adminSupabase().rpc('academyos_admission_sibling_flags',{
    p_workspace:workspaceId,p_admissions:admissions,
  });
  if (error) throw error;
  return new Map(((data ?? []) as {admission_id:string;status:AdmissionSiblingStatus}[])
    .map(({admission_id,status})=>[admission_id,status]));
}
