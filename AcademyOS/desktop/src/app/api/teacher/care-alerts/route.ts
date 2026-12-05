
import type {NextRequest} from 'next/server';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {academicScope} from '@/server/tenancy/academic-scope';
import {careAlertError} from '@/features/medical/server/care-alerts';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),classId=params.get('classId');
  const page=medicalPage(params.get('page'));
  if(!workspaceId||!workspaceIdPattern.test(workspaceId)||(classId!==null&&!medicalRecordKey(classId))||page===null)
    return academicReply({error:'Choose a valid care alerts view.'},400);
  try {
    const scope=await academicScope(workspaceId,'teacher');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_teacher_care_alerts',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.teacherId,
      p_class:classId,p_page:page,
    });
    return error?careAlertError(error):academicReply(data);
  } catch(error) {return careAlertError(error)}
}
