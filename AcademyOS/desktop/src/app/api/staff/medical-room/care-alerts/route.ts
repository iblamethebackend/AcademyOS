
import type {NextRequest} from 'next/server';
import {careAlertTitleLimit,careAlertInstructionsLimit,careAlertText} from '@/features/medical/lib/medical-care-alerts';
import {validCanteenAllergens} from '@/features/canteen/lib/canteen';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {careAlertError} from '@/features/medical/server/care-alerts';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),student=params.get('student');
  const page=medicalPage(params.get('page'));
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!medicalRecordKey(student)||page===null)
    return academicReply({error:'Choose a student at an assigned campus.'},400);
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_medical_care_alerts',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_student:student,p_page:page,
    });
    return error?careAlertError(error):academicReply(data);
  } catch(error) {return careAlertError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,student,id,action,title,instructions,allergens,expected}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!medicalRecordKey(student)||!uuid(id)
    ||(action!=='publish'&&action!=='withdraw'&&action!=='classify_allergens'))
    return academicReply({error:'Choose a valid student and care alert action.'},400);
  const safeTitle=careAlertText(title,careAlertTitleLimit);
  const safeInstructions=careAlertText(instructions,careAlertInstructionsLimit,true);
  if(action==='publish'&&(!safeTitle||!safeInstructions))
    return academicReply({error:'Enter a title and instructions for teachers.'},400);
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    if(action==='classify_allergens') {
      if (!validCanteenAllergens(allergens) || !validCanteenAllergens(expected))
        return academicReply({error:'Choose valid Canteen allergen labels.'},400);
      const {error}=await scope.admin.rpc('academyos_classify_care_alert_allergens',{
        p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
        p_campus:campus,p_student:student,p_id:id,p_allergens:allergens,p_expected:expected,
      });
      return error?careAlertError(error):academicReply({saved:true});
    }
    const {error}=await scope.admin.rpc('academyos_change_care_alert',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_student:student,p_id:id,p_action:action,p_title:safeTitle,p_instructions:safeInstructions,
    });
    return error?careAlertError(error):academicReply({saved:true});
  } catch(error) {return careAlertError(error)}
}
