import 'server-only';

import type { NextRequest } from 'next/server';
import { academicTimezone } from '@/features/academics/lib/academic-timetable';
import { familyEmail } from '@/features/family-portal/lib/family-portals';
import { messageLengthLimit, readParentTeacherReplyHours } from '@/features/communications/lib/parent-teacher-messages';
import { isSameOrigin } from '@/server/http/request-origin';
import { workspaceIdPattern } from '@/features/people/lib/workspace-roles';
import { academicReply, academicScope } from '@/server/tenancy/academic-scope';
import { adminSupabase } from '@/server/supabase/admin';
import { familyStorageMissing, readFamilyLinks } from '@/server/tenancy/family-access';
import { serverSupabase } from '@/server/supabase/server';

type Audience = 'teacher' | 'guardian';

const isId = (value: unknown): value is string => typeof value === 'string' && workspaceIdPattern.test(value);

function isClass(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 &&
    value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}

function messageError(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === '42501') return academicReply({ error: 'This conversation is unavailable.' }, 403);
  if (code === '40001' || code === '40P01')
    return academicReply({ error: message || 'The conversation changed. Refresh and try again.' }, 409);
  if (code === '22023') return academicReply({ error: message || 'Check the message details.' }, 400);
  if (familyStorageMissing(error)) return academicReply({ error: 'Messages need the school database update.' }, 503);
  return academicReply({ error: 'Messages could not be reached. Try again.' }, 503);
}

async function messageScope(audience: Audience, identity: string) {
  if (audience === 'teacher') {
    const scope = await academicScope(identity, 'teacher');
    if (scope.failure) return { failure: scope.failure };
    return { admin: scope.admin, state: scope.state, args: {
      p_workspace: identity, p_revision: scope.revision, p_actor: scope.userId,
      p_member: scope.memberId, p_link: null, p_email: null,
    } };
  }
  const { data: { user }, error } = await (await serverSupabase()).auth.getUser();
  const email = familyEmail(user?.email);
  if (error || !user?.email_confirmed_at || !email)
    return { failure: academicReply({ error: 'Sign in with a verified parent account.' }, 401) };

  const [access] = await readFamilyLinks(user, identity);
  if (!access?.choice.student || access.choice.role !== 'guardian')
    return { failure: academicReply({ error: 'Choose an active parent link for this child.' }, 403) };

  return { admin: adminSupabase(), state: access.state, args: {
    p_workspace: null, p_revision: access.revision, p_actor: user.id,
    p_member: null, p_link: identity, p_email: email,
  } };
}

export async function readParentTeacherMessages(request: NextRequest, audience: Audience) {
  const { searchParams } = request.nextUrl;
  const identity = searchParams.get(audience === 'teacher' ? 'workspaceId' : 'link');
  const classId = searchParams.get('classId');
  const contact = searchParams.get('contact');
  const before = searchParams.get('before');
  const page = searchParams.get('page') ?? '0';
  const search = (searchParams.get('search') ?? '').trim();
  if (!isId(identity) || (classId !== null && !isClass(classId)) ||
      (contact !== null && (!isId(contact) || !classId)) ||
      (before !== null && (!/^[1-9]\d{0,9}$/.test(before) || Number(before) > 2147483647 || !contact)) ||
      !/^\d{1,5}$/.test(page) || Number(page) > 10000 || search.length > 100) {
    return academicReply({ error: 'Choose a valid conversation or message page.' }, 400);
  }

  try {
    const scope = await messageScope(audience, identity);
    if (scope.failure) return scope.failure;
    const args = { ...scope.args, p_class: classId };
    const { data, error } = contact
      ? await scope.admin.rpc('academyos_read_parent_teacher_thread', {
          ...args, p_contact: contact, p_before: before === null ? null : Number(before),
        })
      : await scope.admin.rpc('academyos_read_parent_teacher_inbox', {
          ...args, p_page: Number(page), p_search: search, p_summary: searchParams.get('summary') === '1',
        });
    if (error) return messageError(error);
    if (!contact) return academicReply(data);
    const hours = readParentTeacherReplyHours(scope.state.parentTeacherReplyHours);
    return academicReply({
      ...data,
      replyHours: hours && { ...hours, timezone: academicTimezone(scope.state) },
    });
  } catch (error) {
    return messageError(error);
  }
}

export async function changeParentTeacherMessages(request: NextRequest, audience: Audience) {
  if (!isSameOrigin(request)) return academicReply({ error: 'Invalid request origin.' }, 403);
  const payload = await request.json().catch(() => null);
  const { workspaceId, link, classId, contact, action, requestId, text, through } = payload ?? {};
  const identity = audience === 'teacher' ? workspaceId : link;
  const body = typeof text === 'string' ? text.trim() : '';
  if (!isId(identity) || !isClass(classId) || !isId(contact) ||
      (action !== 'send' && action !== 'read') ||
      (action === 'send' && (!isId(requestId) || !body || body.length > messageLengthLimit || body.includes('\0'))) ||
      (action === 'read' && (!Number.isInteger(through) || through < 1 || through > 2147483647))) {
    return academicReply({ error: 'Check the conversation and message details.' }, 400);
  }

  try {
    const scope = await messageScope(audience, identity);
    if (scope.failure) return scope.failure;
    const { error } = await scope.admin.rpc('academyos_change_parent_teacher_thread', {
      ...scope.args, p_class: classId, p_contact: contact, p_action: action,
      p_request: action === 'send' ? requestId : null,
      p_body: action === 'send' ? body : null,
      p_through: action === 'read' ? through : null,
    });
    return error ? messageError(error) : academicReply({ saved: true });
  } catch (error) {
    return messageError(error);
  }
}
