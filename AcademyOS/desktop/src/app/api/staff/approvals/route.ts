import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {approvalActions,approvalRoles,approvalTabs,type ApprovalItem,type ApprovalView} from '@/features/communications/lib/approvals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {admissionSiblingFlags} from '@/features/admissions/server/admission-sibling-priority';
import {approvalError,approvalScope,decideApproval} from '@/features/communications/server/approvals';

function approvalView(value:unknown):value is ApprovalView {
  return typeof value==='string' && Object.hasOwn(approvalRoles,value);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const view = params.get('view');
  const tab = params.get('tab') ?? 'pending';
  const page = Number(params.get('page') ?? '0');
  if (!approvalView(view) || !Object.hasOwn(approvalTabs,tab) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid approvals view.'},400);
  try {
    const access = await approvalScope(params.get('workspaceId') ?? '',view);
    if (access.failure) return access.failure;
    const scope = access.scope;
    const {data,error} = await adminSupabase().rpc('academyos_approvals_inbox',{
      p_workspace:scope.workspaceId,p_setup_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:approvalRoles[view],p_tab:tab,p_page:page,
    });
    if (error) return approvalError(error);
    const items = data.items as ApprovalItem[];
    // The inbox RPC already scopes pending offers to the authorized reviewer and campus.
    const pendingOffers = tab==='history' ? [] : items.filter(item=>item.workflow==='admission_offer');
    const flags = await admissionSiblingFlags(scope.workspaceId,pendingOffers.map(item=>item.id));
    return academicReply({...data,items:items.map(item=>item.workflow==='admission_offer' && flags.has(item.id)
      ? {...item,siblingPriority:flags.get(item.id)} : item),timezone:academicTimezone(scope.state)});
  } catch (error) {
    return approvalError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if (!approvalView(body?.view) || typeof body.workspaceId!=='string' || typeof body.workflow!=='string' ||
      !Object.hasOwn(approvalActions,body.workflow)) return academicReply({error:'Choose a valid approval.'},400);
  try {
    const access = await approvalScope(body.workspaceId,body.view);
    return access.failure ?? await decideApproval(access.scope,body,body.workflow);
  } catch (error) {
    return approvalError(error);
  }
}
