import type {NextRequest} from 'next/server';
import {consentLabels} from '@/features/medical/lib/medical-camps';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),camp=params.get('camp');
  const status=params.get('status')??'all',page=medicalPage(params.get('page'));
  if(!workspaceId||!workspaceIdPattern.test(workspaceId)||!camp||!workspaceIdPattern.test(camp)||
    !medicalRecordKey(campus)||page===null||(status!=='all'&&!Object.hasOwn(consentLabels,status)))
    return academicReply({error:'Choose a valid camp, consent filter and page.'},400);

  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_medical_camp_consent_register',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_camp:camp,p_status:status,p_page:page,
    });
    if(error?.code==='42501')return academicReply({error:'This camp is outside your assigned access.'},403);
    if(error?.code==='40001')return academicReply({error:error.message},409);
    if(error)throw error;
    return academicReply(data);
  } catch {
    return academicReply({error:'The consent register could not be loaded. Try again shortly.'},503);
  }
}
