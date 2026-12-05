import 'server-only';

import type { NextRequest } from 'next/server';
import { familyEmail } from '@/features/family-portal/lib/family-portals';
import { earliestLeaveDate, latestLeaveDate, leaveTextLimit } from '@/features/academics/lib/student-leave';
import { validTaskDate } from '@/features/staff-shell/lib/staff-tasks';
import { isSameOrigin } from '@/server/http/request-origin';
import { workspaceIdPattern } from '@/features/people/lib/workspace-roles';
import { academicReply, academicScope } from '@/server/tenancy/academic-scope';
import { adminSupabase } from '@/server/supabase/admin';
import { familyStorageMissing, readFamilyLinks } from '@/server/tenancy/family-access';
import { serverSupabase } from '@/server/supabase/server';

type Audience = 'teacher' | 'guardian';

function isId(value: unknown): value is string {
  return typeof value === 'string' && workspaceIdPattern.test(value);
}

function isClass(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 &&
    value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}

function leaveError(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === '42501') return academicReply({ error: 'This leave request is unavailable to your account.' }, 403);
  if (code === '23P01') return academicReply({ error: 'There is already a pending or approved leave request for these dates.' }, 409);
  if (code === '40001') return academicReply({ error: message || 'The leave request changed. Refresh and try again.' }, 409);
  if (code === '40P01') return academicReply({ error: 'The leave request changed. Try again.' }, 409);
  if (code === '22023') return academicReply({ error: 'Check the dates and details of the leave request.' }, 400);
  if (familyStorageMissing(error)) return academicReply({ error: 'Leave requests need the school database update.' }, 503);
  return academicReply({ error: 'Leave requests could not be reached. Try again.' }, 503);
}

async function guardianScope(link: string) {
  const { data: { user }, error } = await (await serverSupabase()).auth.getUser();
  const email = familyEmail(user?.email);
  if (error || !user?.email_confirmed_at || !email) {
    return { failure: academicReply({ error: 'Sign in with a verified parent account.' }, 401) };
  }
  const [access] = await readFamilyLinks(user, link);
  if (!access?.choice.student || access.choice.role !== 'guardian') {
    return { failure: academicReply({ error: 'Choose an active parent link for this child.' }, 403) };
  }
  return { admin: adminSupabase(), args: {
    p_link: link, p_actor: user.id, p_email: email, p_revision: access.revision,
  } };
}

export async function readStudentLeave(request: NextRequest, audience: Audience) {
  const { searchParams } = request.nextUrl;
  const identity = searchParams.get(audience === 'guardian' ? 'link' : 'workspaceId');
  const classId = searchParams.get('classId');
  const review = searchParams.get('review') ?? 'pending';
  const page = searchParams.get('page') ?? '0';
  if (!isId(identity) || (audience === 'teacher' && !isClass(classId)) ||
      (review !== 'pending' && review !== 'reviewed') || !/^\d{1,5}$/.test(page) || Number(page) > 10000) {
    return academicReply({ error: 'Choose a valid leave requests page.' }, 400);
  }
  try {
    const filters = { p_reviewed: review === 'reviewed', p_page: Number(page) };
    if (audience === 'guardian') {
      const scope = await guardianScope(identity);
      if (scope.failure) return scope.failure;
      const { data, error } = await scope.admin.rpc('academyos_read_student_leave', {
        ...scope.args, ...filters, p_workspace: null, p_member: null, p_class: null,
      });
      return error ? leaveError(error) : academicReply(data);
    }
    const scope = await academicScope(identity, 'teacher');
    if (scope.failure) return scope.failure;
    const { data, error } = await scope.admin.rpc('academyos_read_student_leave', {
      ...filters, p_workspace: identity, p_revision: scope.revision, p_actor: scope.userId,
      p_member: scope.memberId, p_class: classId, p_link: null, p_email: null,
    });
    return error ? leaveError(error) : academicReply(data);
  } catch (error) {
    return leaveError(error);
  }
}

export async function submitStudentLeave(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({ error: 'Invalid request origin.' }, 403);
  const { link, id, startsOn, endsOn, reason } = (await request.json().catch(() => null)) ?? {};
  const body = typeof reason === 'string' ? reason.trim() : '';
  if (!isId(link) || !isId(id) || !validTaskDate(startsOn) || !validTaskDate(endsOn) ||
      startsOn < earliestLeaveDate || endsOn > latestLeaveDate || endsOn < startsOn ||
      !body || body.length > leaveTextLimit || body.includes('\0')) {
    return academicReply({ error: 'Enter a valid date range and leave reason.' }, 400);
  }
  try {
    const scope = await guardianScope(link);
    if (scope.failure) return scope.failure;
    const { error } = await scope.admin.rpc('academyos_submit_student_leave', {
      ...scope.args, p_id: id, p_starts: startsOn, p_ends: endsOn, p_reason: body,
    });
    return error ? leaveError(error) : academicReply({ saved: true });
  } catch (error) {
    return leaveError(error);
  }
}

export async function reviewStudentLeave(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({ error: 'Invalid request origin.' }, 403);
  const { workspaceId, classId, id, decision, note } = (await request.json().catch(() => null)) ?? {};
  const body = typeof note === 'string' ? note.trim() : '';
  if (!isId(workspaceId) || !isClass(classId) || !isId(id) ||
      (decision !== 'approved' && decision !== 'declined') ||
      (note != null && typeof note !== 'string') || body.length > leaveTextLimit || body.includes('\0')) {
    return academicReply({ error: 'Choose a valid leave request and decision.' }, 400);
  }
  try {
    const scope = await academicScope(workspaceId, 'teacher');
    if (scope.failure) return scope.failure;
    const { error } = await scope.admin.rpc('academyos_review_student_leave', {
      p_workspace: workspaceId, p_revision: scope.revision, p_actor: scope.userId,
      p_member: scope.memberId, p_class: classId, p_id: id, p_decision: decision, p_note: body || null,
    });
    return error ? leaveError(error) : academicReply({ saved: true });
  } catch (error) {
    return leaveError(error);
  }
}
