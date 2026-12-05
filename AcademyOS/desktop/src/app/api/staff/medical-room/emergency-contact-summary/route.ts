import type {NextRequest} from 'next/server';
import {medicalRecordKey} from '@/features/medical/lib/medical-room';
import {academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspace=params.get('workspaceId'),campus=params.get('campus');
  if(!workspace||!workspaceIdPattern.test(workspace)||(campus!==null&&!medicalRecordKey(campus)))
    return academicReply({error:'Choose a valid campus.'},400);

  try {
    const scope=await academicScope(workspace,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_medical_emergency_contact_summary',{
      p_workspace:workspace,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus,
    });
    if(error)throw error;
    return academicReply(data);
  } catch(error) {
    const {code}=(error??{}) as {code?:string};
    if(code==='42501')return academicReply({error:'Choose one of your assigned campuses.'},403);
    if(code==='40001')return academicReply({error:'School setup changed. Refresh the Medical Room.'},409);
    return academicReply({error:'Student health counts could not be loaded.'},503);
  }
}
