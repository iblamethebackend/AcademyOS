import 'server-only';
import {approvalActions,approvalReasonRequired,approvalRoles,type ApprovalAction,type ApprovalView,type ReviewWorkflow} from '@/features/communications/lib/approvals';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {type WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {staffMembership} from '@/server/tenancy/staff';
import {workspaceIdPattern,isUuid} from '@/shared/lib/ids';

type ApprovalScope = {workspaceId:string;userId:string;memberId:string;view:ApprovalView;state:WorkspaceRoleConfiguration;revision:number};

export async function approvalScope(workspaceId:string,view:ApprovalView):Promise<
  {scope:ApprovalScope;failure?:never}|{failure:ReturnType<typeof academicReply>;scope?:never}
> {
  if (!workspaceIdPattern.test(workspaceId)) return {failure:academicReply({error:'Choose a valid school.'},400)};
  const {data:{user},error} = await (await serverSupabase()).auth.getUser();
  if (error || !user?.email_confirmed_at) return {failure:academicReply({error:'Sign in with a verified account to review approvals.'},401)};
  const access = await staffMembership(user.id,undefined,workspaceId,{email:user.email,requiredRole:approvalRoles[view]});
  if (!access) return {failure:academicReply({error:'An active '+approvalRoles[view]+' assignment is required.'},403)};
  return {scope:{workspaceId,userId:user.id,memberId:access.member.id,view,state:access.state,revision:access.workspace.revision}};
}

export function approvalError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='42501' && message) return academicReply({error:message},403);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error)) return academicReply({error:'Approvals are waiting for the school database update.'},503);
  return academicReply({error:'Approvals could not be reached. Try again shortly.'},503);
}

export async function decideApproval(scope:ApprovalScope,body:Record<string,unknown>,workflow:ReviewWorkflow) {
  const {id,revision,action} = body;
  const actions:readonly ApprovalAction[] = approvalActions[workflow];
  if (!isUuid(id) || !Number.isInteger(revision) || typeof revision!=='number' ||
      revision<1 || revision>2147483646 || !actions.includes(action as ApprovalAction))
    return academicReply({error:'Choose a valid approval action.'},400);
  const note = typeof body.note==='string' ? body.note.trim() : '';
  if (note.length>300 || note.includes('\0') || (approvalReasonRequired(action as ApprovalAction)&&note.length<5))
    return academicReply({error:'Enter a brief reason between 5 and 300 characters.'},400);
  const args = {
    p_workspace:scope.workspaceId,p_setup_revision:scope.revision,p_id:id,p_revision:revision,
    p_actor:scope.userId,p_member:scope.memberId,p_role:approvalRoles[scope.view],p_action:action,
  };
  const admin = adminSupabase();
  const {error} = workflow==='admission_offer'
    ? await admin.rpc('academyos_decide_admission_offer',{...args,p_note:note})
    : await admin.rpc(workflow==='certificate'?'academyos_update_certificate':'academyos_update_report_run',{
      ...args,p_values:{note,reason:note,today:academicToday(scope.state)},
    });
  return error ? approvalError(error) : academicReply({saved:true});
}
