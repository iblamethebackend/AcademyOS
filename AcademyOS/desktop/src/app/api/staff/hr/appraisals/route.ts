import type {NextRequest} from 'next/server';
import {appraisalFilters} from '@/features/hr/lib/hr-appraisals';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const identifier=(value:unknown):value is string=>typeof value==='string'&&value.length<=64&&value.trim()===value
  &&value.length>0&&!/[\u0000-\u001f\u007f]/.test(value);
const date=(value:unknown):value is string=>validTaskDate(value)&&!value.startsWith('0000');
const note=(value:unknown):value is string=>typeof value==='string'&&value.length<=2000&&!value.includes('\u0000');

function appraisalError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a staff member or appraisal at an assigned campus.'},403);
  if(code==='23505') return academicReply({error:'An appraisal already exists for this staff member, campus and review period.'},409);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Appraisals are waiting for the school database update.'},503);
  return academicReply({error:'Appraisals could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const staff=params.get('staff');
  const filter=params.get('filter')??'all';
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(staff!==null&&!identifier(staff))||!Object.hasOwn(appraisalFilters,filter)
     ||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid appraisal view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_appraisals',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_staff:staff,p_filter:filter,p_page:page,
    });
    return error?appraisalError(error):academicReply(data);
  } catch(error) {return appraisalError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,revision,action,staff,campus,startsOn,endsOn,feedback,goals}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647
     ||(action!=='save'&&action!=='finalize')
     ||(revision===0&&(action!=='save'||!identifier(staff)||!identifier(campus)))
     ||(revision>0&&(staff!==undefined||campus!==undefined))
     ||(action==='save'&&(!date(startsOn)||!date(endsOn)||endsOn<startsOn||!note(feedback)||!note(goals)))
     ||(action==='finalize'&&(startsOn!==undefined||endsOn!==undefined||feedback!==undefined||goals!==undefined)))
    return academicReply({error:'Check the review period, feedback and development goals.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_appraisal',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_expected:revision,p_action:action,p_staff:staff??null,p_campus:campus??null,
      p_start:startsOn??null,p_end:endsOn??null,p_feedback:feedback??null,p_goals:goals??null,
    });
    return error?appraisalError(error):academicReply({saved:true});
  } catch(error) {return appraisalError(error)}
}
