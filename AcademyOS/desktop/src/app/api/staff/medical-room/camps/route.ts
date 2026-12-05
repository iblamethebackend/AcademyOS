import type {NextRequest} from 'next/server';
import {medicalCampActions,medicalCampKinds,medicalCampViews} from '@/features/medical/lib/medical-camps';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const clockTime=(value:unknown):value is string=>typeof value==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);

function campField(value:unknown,limit:number) {
  if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))return undefined;
  const text=value.trim();
  return text.length>0&&text.length<=limit?text:undefined;
}

function campError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'Choose a camp at one of your assigned campuses.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'&&message)return academicReply({error:message},400);
  if(code==='23514'||code==='22007'||code==='22008'||code==='22P02')
    return academicReply({error:'Check the camp date and times and try again.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Camp scheduling is waiting for the school database update.'
    :'The camp schedule could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const view=params.get('view')??'upcoming',page=medicalPage(params.get('page'));
  if(!uuid(workspaceId)||(campus!==null&&!medicalRecordKey(campus))||!Object.hasOwn(medicalCampViews,view)||page===null)
    return academicReply({error:'Choose a valid camp schedule view.'},400);

  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_medical_camps',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_page:page,
    });
    return error?campError(error):academicReply(data);
  } catch(error) {return campError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campus,id,action,revision}=body??{};
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!uuid(id)||!medicalCampActions.some(option=>option===action))
    return academicReply({error:'Choose a valid camp action.'},400);
  if(action!=='schedule'&&(!Number.isInteger(revision)||revision<1||revision>=2147483647))
    return academicReply({error:'Refresh the camp schedule before saving.'},400);

  let values=null;
  if(action!=='cancel') {
    const {kind,date,startsAt,endsAt}=body;
    const title=campField(body.title,100),venue=campField(body.venue,120);
    if(typeof kind!=='string'||!Object.hasOwn(medicalCampKinds,kind)||!title||!venue||
      !validTaskDate(date)||date.startsWith('0000')||!clockTime(startsAt)||!clockTime(endsAt)||startsAt>=endsAt)
      return academicReply({error:'Enter a camp name, type, venue, date, and an end time after the start time.'},400);
    values={kind,title,venue,date,startsAt,endsAt};
  }
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_medical_camp',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_id:id,p_action:action,p_expected:action==='schedule'?null:revision,p_values:values,
    });
    return error?campError(error):academicReply({saved:true});
  } catch(error) {return campError(error)}
}
