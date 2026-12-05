import type {NextRequest} from 'next/server';
import {medicalAttendanceStatuses} from '@/features/medical/lib/medical-camps';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

function field(value:unknown,limit:number) {
  return typeof value==='string'&&value.length<=limit&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():undefined;
}

function attendanceError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'This camp or student is outside your assigned campus access.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'||code==='23514')return academicReply({error:'Check the camp attendance details.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Camp attendance is waiting for the school database update.'
    :'The camp register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),camp=params.get('camp');
  const view=params.get('view')??'register',query=field(params.get('q')??'',100),page=medicalPage(params.get('page'));
  const student=params.get('student');
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!uuid(camp)||(view!=='register'&&view!=='students'&&view!=='consent')||(view==='consent'&&!medicalRecordKey(student))||
    page===null||query===undefined||(view==='students'&&(query.length<2||page!==0)))
    return academicReply({error:'Choose a valid camp register view.'},400);

  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    if(view==='consent') {
      const {data,error}=await scope.admin.rpc('academyos_medical_student_consent',{
        p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
        p_campus:campus,p_camp:camp,p_student:student,
      });
      return error?attendanceError(error):academicReply(data);
    }
    const {data,error}=await scope.admin.rpc('academyos_read_medical_camp_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_camp:camp,p_view:view,p_query:query,p_page:page,
    });
    return error?attendanceError(error):academicReply(data);
  } catch(error) {return attendanceError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campus,camp,student,revision,status}=body??{};
  const vaccine=field(body?.vaccine??'',100),batch=field(body?.batch??'',64);
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!uuid(camp)||!medicalRecordKey(student)||
    !Number.isInteger(revision)||revision<0||revision>=2147483647||
    typeof status!=='string'||!Object.hasOwn(medicalAttendanceStatuses,status)||(status==='voided'&&revision===0)||
    vaccine===undefined||batch===undefined||(status!=='vaccinated'&&(vaccine||batch)))
    return academicReply({error:'Check the camp attendance details.'},400);

  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_medical_camp_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_camp:camp,p_student:student,p_expected:revision,p_status:status,p_vaccine:vaccine,p_batch:batch,
    });
    return error?attendanceError(error):academicReply({saved:true});
  } catch(error) {return attendanceError(error)}
}
