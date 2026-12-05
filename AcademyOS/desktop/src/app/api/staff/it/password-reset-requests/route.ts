import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {passwordResetFilters,passwordResetOutcomes,passwordResetReasons} from '@/features/it/lib/it-password-reset-requests';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const isCampus=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=64&&
  !/[\u0000-\u001f\u007f]/.test(value);
const hasOption=(options:object,value:unknown)=>typeof value==='string'&&Object.hasOwn(options,value);

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'Choose a password reset request for an assigned campus.'},403);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'You already have an open password reset request. Check its status in your account.'},409);
  if (code==='22023' || code==='23502' || code==='23514') return academicReply({error:'Check the password reset request details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Password reset requests are waiting for the school database update.'},503);
  return academicReply({error:'Password reset requests could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const view=params.get('view')??'mine',filter=params.get('filter')??'open',page=Number(params.get('page')??0);
  if (!isId(workspaceId) || (view!=='mine' && view!=='queue') ||
    campus!==null && (view!=='queue' || !isCampus(campus)) ||
    !hasOption(passwordResetFilters,filter) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid password reset request view.'},400);

  try {
    const scope=await academicScope(workspaceId,view==='queue'?'school_it':'staff');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_it_password_reset_requests',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_view:view,p_campus:campus,p_filter:filter,p_page:page,
    });
    return error?failure(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {return failure(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action,campusId,reason,outcome}=body??{};
  if (!isId(workspaceId) || !isId(id) || (action!=='submit' && action!=='review' && action!=='resolve') ||
    action==='submit' && (!isCampus(campusId) || !hasOption(passwordResetReasons,reason)) ||
    action==='resolve' && !hasOption(passwordResetOutcomes,outcome))
    return academicReply({error:'Choose a valid password reset request action.'},400);

  try {
    const scope=await academicScope(workspaceId,action==='submit'?'staff':'school_it');
    if (scope.failure) return scope.failure;
    const actor={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_id:id};
    const {error}=action==='submit'
      ?await scope.admin.rpc('academyos_submit_it_password_reset_request',{...actor,p_campus:campusId,p_reason:reason})
      :await scope.admin.rpc('academyos_review_it_password_reset_request',{
        ...actor,p_action:action,p_outcome:action==='resolve'?outcome:null,
      });
    return error?failure(error):academicReply({saved:true});
  } catch (error) {return failure(error)}
}
