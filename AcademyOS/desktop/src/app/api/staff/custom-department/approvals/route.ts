import type { NextRequest } from 'next/server';
import { isSameOrigin } from '@/server/http/request-origin';
import { academicReply, academicScope } from '@/server/tenancy/academic-scope';
import { approvalError } from '@/features/communications/server/approvals';
import { workspaceIdPattern } from '@/features/people/lib/workspace-roles';

const uuid = (value: unknown): value is string =>
  typeof value === 'string' && workspaceIdPattern.test(value);

function campusId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 &&
    value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}

function commentText(value: unknown, length: number, required: boolean) {
  if (typeof value !== 'string' || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return null;
  const clean = value.trim();
  return clean.length <= length && (!required || clean.length > 0) ? clean : null;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const campus = params.get('campus');
  const tab = params.get('tab') ?? 'pending';
  const page = params.get('page') ?? '0';
  if (!uuid(workspaceId) || !campusId(campus) || (tab !== 'pending' && tab !== 'history') ||
    !/^\d{1,5}$/.test(page) || Number(page) > 10000) {
    return academicReply({ error: 'Choose a valid campus and request approvals view.' }, 400);
  }
  try {
    const scope = await academicScope(workspaceId, 'staff');
    if (scope.failure) return scope.failure;
    const { data, error } = await scope.admin.rpc('academyos_read_custom_department_request_approvals', {
      p_workspace: workspaceId, p_revision: scope.revision, p_actor: scope.userId, p_member: scope.memberId,
      p_campus: campus, p_tab: tab, p_page: Number(page),
    });
    return error ? approvalError(error) : academicReply(data);
  } catch (error) {
    return approvalError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({ error: 'Invalid request origin.' }, 403);
  const body = await request.json().catch(() => null);
  const { workspaceId, campusId: campus, id, action, decision } = body ?? {};
  if (!uuid(workspaceId) || !campusId(campus) || !uuid(id) || (action !== 'submit' && action !== 'decide')) {
    return academicReply({ error: 'Choose a valid request and campus.' }, 400);
  }

  let title: string | null = null;
  let details: string | null = null;
  let comment: string | null = null;
  if (action === 'submit') {
    title = typeof body.title === 'string' && !/[\u0000-\u001f\u007f]/.test(body.title) ? body.title.trim() : null;
    details = commentText(body.details ?? '', 1200, false);
    if (!title || title.length > 120 || details === null) {
      return academicReply({ error: 'Check the request title and details.' }, 400);
    }
  } else {
    comment = commentText(body.comment, 600, true);
    if (!comment || (decision !== 'approved' && decision !== 'declined')) {
      return academicReply({ error: 'Choose a decision and enter a comment.' }, 400);
    }
  }

  try {
    const scope = await academicScope(workspaceId, 'staff');
    if (scope.failure) return scope.failure;
    const { error } = await scope.admin.rpc('academyos_change_custom_department_request_approval', {
      p_workspace: workspaceId, p_revision: scope.revision, p_actor: scope.userId, p_member: scope.memberId,
      p_campus: campus, p_action: action, p_id: id, p_title: title, p_details: details,
      p_decision: action === 'decide' ? decision : null, p_comment: comment,
    });
    return error ? approvalError(error) : academicReply({ saved: true });
  } catch (error) {
    return approvalError(error);
  }
}
