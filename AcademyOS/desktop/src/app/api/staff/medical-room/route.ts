
import type {NextRequest} from 'next/server';
import {medicalCallbacks,medicalPage,medicalRecordKey,medicalRole} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const staffRoles={medical:medicalRole,principal:'Principal',director:'Director'} as const;

function medicalError(error:unknown,summary=false) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'This Medical Room record is outside your assigned access.'},403);
  if (code==='40001'&&message) return academicReply({error:message},409);
  if (summary&&code==='23514') return academicReply({error:'Medical Room activity could not be loaded. Try again shortly.'},503);
  if (code==='22023'||code==='23514') return academicReply({error:message&&code==='22023'?message:'Check the visit details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The Medical Room is waiting for the school database update.'},503);
  return academicReply({error:'Medical Room records could not be reached. Try again shortly.'},503);
}

function note(value:unknown,maximum:number) {
  if(typeof value!=='string')return null;
  const text=value.trim();
  return text&&text.length<=maximum&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)?text:null;
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),on=params.get('on');
  const query=params.get('q')??'',page=medicalPage(params.get('page'));
  const audience=params.get('audience')??'medical',view=params.get('view')??'log';
  if (!uuid(workspaceId)||page===null||query.length>100||(campus!==null&&!medicalRecordKey(campus))
    ||(on!==null&&(!validTaskDate(on)||on.startsWith('0000')||view!=='log'))
    ||!(audience==='medical'?['log','callbacks','students','context'].includes(view)
      :(audience==='director'||audience==='principal')&&view==='summary'))
    return academicReply({error:'Choose a valid Medical Room view.'},400);

  try {
    const scope=await academicScope(workspaceId,audience as keyof typeof staffRoles);
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_medical_staff',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:staffRoles[audience as keyof typeof staffRoles],p_view:view,p_campus:campus,p_on:on,p_query:query,p_page:page,
    });
    return error?medicalError(error,view==='summary'):academicReply(data);
  } catch(error) {return medicalError(error,view==='summary')}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,action,campusId,studentId,reason,careGiven,sentHome,callback}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!uuid(id)||(action!=='record'&&action!=='complete_callback'))
    return academicReply({error:'Choose a valid visit action.'},400);
  const visitReason=note(reason,1000),visitCare=note(careGiven,1600);
  if(action==='record'&&(!medicalRecordKey(campusId)||!medicalRecordKey(studentId)||!visitReason||!visitCare
    ||typeof sentHome!=='boolean'||typeof callback!=='string'||!Object.hasOwn(medicalCallbacks,callback)))
    return academicReply({error:'Choose a student and enter the reason, care given and callback status.'},400);

  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const identity={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_id:id};
    const {error}=action==='complete_callback'
      ? await scope.admin.rpc('academyos_medical_complete_callback',identity)
      : await scope.admin.rpc('academyos_medical_record',{
        ...identity,p_campus:campusId,p_student:studentId,p_reason:visitReason,p_care:visitCare,p_sent_home:sentHome,p_callback:callback,
      });
    return error?medicalError(error):academicReply({saved:true});
  } catch(error) {return medicalError(error)}
}
