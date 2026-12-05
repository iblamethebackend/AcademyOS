import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyNoticeApprovalRoles,type FamilyNoticeApprovalView} from '@/features/communications/lib/family-notice-approvals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {approvalError} from '@/features/communications/server/approvals';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function validView(view:unknown):view is FamilyNoticeApprovalView {
  return typeof view==='string' && Object.hasOwn(familyNoticeApprovalRoles,view);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId')??'', view=params.get('view');
  const tab=params.get('tab')??'pending', page=params.get('page')??'0';
  if (!workspaceIdPattern.test(workspaceId) || !validView(view) ||
      (tab!=='pending'&&tab!=='history') || !/^\d{1,5}$/.test(page) || Number(page)>10000)
    return academicReply({error:'Choose a valid announcement approval view.'},400);
  try {
    const scope=await academicScope(workspaceId,view);
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_family_notice_approvals',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:familyNoticeApprovalRoles[view],p_tab:tab,p_page:Number(page),
    });
    return error ? approvalError(error) : academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {
    return approvalError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const values=await request.json().catch(()=>null);
  const {workspaceId,view,id,action}=values??{};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof id!=='string' || !workspaceIdPattern.test(id) || !validView(view) ||
      (action!=='submit'&&action!=='approve'&&action!=='decline'))
    return academicReply({error:'Choose a valid announcement approval action.'},400);

  const title=action==='submit'&&typeof values.title==='string'?values.title.trim():null;
  const body=action==='submit'&&typeof values.body==='string'?values.body.trim():null;
  const note=action==='decline'&&typeof values.note==='string'?values.note.trim():null;
  if (action==='submit' && (!title || title.length<3 || title.length>120 || !body || body.length>2000 ||
      title.includes('\0') || body.includes('\0')))
    return academicReply({error:'Enter a notice title and message.'},400);
  if (action==='decline' && (!note || note.length<5 || note.length>300 || note.includes('\0')))
    return academicReply({error:'Enter a reason between 5 and 300 characters.'},400);

  try {
    const scope=await academicScope(workspaceId,view);
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_family_notice_approval',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:familyNoticeApprovalRoles[view],p_id:id,p_action:action,p_title:title,p_body:body,p_note:note,
    });
    return error ? approvalError(error) : academicReply({saved:true});
  } catch (error) {
    return approvalError(error);
  }
}
