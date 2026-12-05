
import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {emergencyContactLimit} from '@/features/medical/lib/medical-health-profile';
import {medicalRecordKey} from '@/features/medical/lib/medical-room';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspace=params.get('workspaceId'),campus=params.get('campus'),student=params.get('student');
  return staffProfile(workspace,campus,student);
}

export async function PATCH(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,student,revision,contact,verified}=await request.json().catch(()=>null)??{};
  if(!Number.isInteger(revision)||revision<1||revision>=2147483647||
    !Number.isInteger(contact)||contact<0||contact>=emergencyContactLimit||typeof verified!=='boolean')
    return academicReply({error:'Choose a valid emergency contact.'},400);
  return staffProfile(workspaceId,campus,student,{revision,contact,verified});
}

async function staffProfile(workspace:unknown,campus:unknown,student:unknown,verification?:{
  revision:number;contact:number;verified:boolean;
}) {
  if(typeof workspace!=='string'||!workspaceIdPattern.test(workspace)||!medicalRecordKey(campus)||!medicalRecordKey(student))
    return academicReply({error:'Choose a student at an assigned campus.'},400);

  try {
    const scope=await academicScope(workspace,'medical');
    if(scope.failure)return scope.failure;
    const identity={
      p_workspace:workspace,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus,p_student:student,
    };
    const {data,error}=verification?await scope.admin.rpc('academyos_verify_emergency_contact',{
      ...identity,p_expected:verification.revision,p_contact:verification.contact,p_verified:verification.verified,
    }):await scope.admin.rpc('academyos_staff_read_health_profile',identity);
    if(error)throw error;
    return academicReply(verification?{saved:true}:data);
  } catch(error) {
    const {code}=(error??{}) as {code?:string};
    if(code==='42501')return academicReply({error:'This health profile is outside your assigned access.'},403);
    if(code==='40001')return academicReply({error:verification
      ?'The profile or school setup changed. Refresh the profile before verifying the contact.'
      :'School setup changed. Refresh the profile.'},409);
    if(code==='22023'&&verification)return academicReply({error:'Choose a valid emergency contact.'},400);
    return academicReply({error:familyStorageMissing(error)
      ?'Health profiles are waiting for the school database update.'
      :verification?'The contact verification could not be saved. Try again shortly.'
      :'The health profile could not be reached. Try again shortly.'},503);
  }
}
