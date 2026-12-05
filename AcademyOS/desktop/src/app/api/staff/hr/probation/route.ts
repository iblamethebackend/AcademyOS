import type {NextRequest} from 'next/server';
import {probationActions,probationFilters} from '@/features/hr/lib/hr-probation';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const date=(value:unknown):value is string=>validTaskDate(value)&&!value.startsWith('0000');

function probationError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a hire at an assigned campus.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Probation reviews are waiting for the school database update.'},503);
  return academicReply({error:'Probation reviews could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const campus=params.get('campus');
  const filter=params.get('filter')??'open';
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(campus!==null&&(!campus.trim()||campus.length>64||/[\u0000-\u001f\u007f]/.test(campus)))
     ||!Object.hasOwn(probationFilters,filter)||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid probation review view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_probation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_campus:campus,p_filter:filter,p_page:page,
    });
    return error?probationError(error):academicReply(data);
  } catch(error) {return probationError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,revision,joiningOn,action,dueOn,note}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647||!date(joiningOn)
     ||typeof action!=='string'||!Object.hasOwn(probationActions,action)
     ||(action==='confirm'?dueOn!==null:!date(dueOn))
     ||typeof note!=='string'||note.length>500||note.includes('\u0000')
     ||(action==='extend'&&!note.trim())||(action==='schedule'&&note.trim()))
    return academicReply({error:'Check the review action, date and notes.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_probation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_candidate:id,
      p_expected:revision,p_joining:joiningOn,p_action:action,p_due:dueOn,p_note:note.trim(),
    });
    return error?probationError(error):academicReply({saved:true});
  } catch(error) {return probationError(error)}
}
