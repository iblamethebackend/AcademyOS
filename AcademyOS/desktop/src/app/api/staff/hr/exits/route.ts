import type {NextRequest} from 'next/server';
import {staffExitStatuses} from '@/features/hr/lib/hr-staff-exits';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const identifier=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=64
  &&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);

function exitError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a staff member or exit at an assigned campus.'},403);
  if(code==='23505') return academicReply({error:'An open exit or a clearance for this date already exists for this staff member.'},409);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Staff exits are waiting for the school database update.'},503);
  return academicReply({error:'Staff exits could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const staff=params.get('staff');
  const filter=params.get('filter')??'open';
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(staff!==null&&!identifier(staff))||!Object.hasOwn(staffExitStatuses,filter)
     ||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid staff exit view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_staff_exits',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_staff:staff,p_filter:filter,p_page:page,
    });
    return error?exitError(error):academicReply(data);
  } catch(error) {return exitError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,revision,action,staff,campus,lastWorkingOn,checklist}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647
     ||(action!=='save'&&action!=='clear'&&action!=='cancel')
     ||(revision===0&&(action!=='save'||!identifier(staff)||!identifier(campus)))
     ||(revision>0&&(staff!==undefined||campus!==undefined))
     ||(action==='save'&&(!validTaskDate(lastWorkingOn)||lastWorkingOn.startsWith('0000')
       ||[checklist?.handover,checklist?.property,checklist?.finance,checklist?.access].some(value=>typeof value!=='boolean')))
     ||(action!=='save'&&(lastWorkingOn!==undefined||checklist!==undefined)))
    return academicReply({error:'Check the last working day and clearance details.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_staff_exit',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_expected:revision,p_action:action,p_staff:staff??null,p_campus:campus??null,
      p_day:lastWorkingOn??null,
      p_checklist:checklist?{handover:checklist.handover,property:checklist.property,
        finance:checklist.finance,access:checklist.access}:null,
    });
    return error?exitError(error):academicReply({saved:true});
  } catch(error) {return exitError(error)}
}
