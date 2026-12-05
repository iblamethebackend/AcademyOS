import type {NextRequest} from 'next/server';
import {onboardingFilters} from '@/features/hr/lib/hr-onboarding';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

function onboardingError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a recorded hire at an assigned campus.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'HR onboarding is waiting for the school database update.'},503);
  return academicReply({error:'Onboarding records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const campus=params.get('campus');
  const filter=params.get('filter')??'in_progress';
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(campus!==null&&(!campus.trim()||campus.length>64||/[\u0000-\u001f\u007f]/.test(campus)))
    ||!Object.hasOwn(onboardingFilters,filter)||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid onboarding view.'},400);
  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_onboarding',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_campus:campus,p_filter:filter,p_page:page,
    });
    return error?onboardingError(error):academicReply(data);
  } catch(error) {return onboardingError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,revision,joiningOn,paperwork,checks,induction}=body??{};
  if(!uuid(workspaceId)||!uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647
    ||(joiningOn!==null&&(!validTaskDate(joiningOn)||joiningOn.startsWith('0000')))
    ||typeof paperwork!=='boolean'||typeof checks!=='boolean'||typeof induction!=='boolean')
    return academicReply({error:'Check the joining date and checklist fields.'},400);
  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_onboarding',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_candidate:id,
      p_expected:revision,p_joining:joiningOn,p_paperwork:paperwork,p_checks:checks,p_induction:induction,
    });
    return error?onboardingError(error):academicReply({saved:true});
  } catch(error) {return onboardingError(error)}
}
