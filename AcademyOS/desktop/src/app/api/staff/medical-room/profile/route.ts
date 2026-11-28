
import type {NextRequest} from 'next/server';
import {medicalRecordKey} from '@/lib/medical-room';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspace=params.get('workspaceId'),campus=params.get('campus'),student=params.get('student');
  if(!workspace||!workspaceIdPattern.test(workspace)||!medicalRecordKey(campus)||!medicalRecordKey(student))
    return academicReply({error:'Choose a student at an assigned campus.'},400);

  try {
    const scope=await academicScope(workspace,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_staff_read_health_profile',{
      p_workspace:workspace,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus,p_student:student,
    });
    if(error)throw error;
    return academicReply(data);
  } catch(error) {
    const {code}=(error??{}) as {code?:string};
    if(code==='42501')return academicReply({error:'This health profile is outside your assigned access.'},403);
    if(code==='40001')return academicReply({error:'School setup changed. Refresh the profile.'},409);
    return academicReply({error:familyStorageMissing(error)
      ?'Health profiles are waiting for the school database update.'
      :'The health profile could not be reached. Try again shortly.'},503);
  }
}
