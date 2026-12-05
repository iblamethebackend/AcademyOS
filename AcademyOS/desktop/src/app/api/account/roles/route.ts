import type {NextRequest} from 'next/server';
import { staffDestination } from '@/features/account/lib/account-routing';
import { isSameOrigin } from '@/server/http/request-origin';
import { selectAccountWorkspace, workspaceRoleOptions } from '@/server/auth/account-access';
import { serverSupabase } from '@/server/supabase/server';
import { schoolAdminRole } from '@/features/people/lib/workspace-roles';
import { workspaceIdPattern } from '@/shared/lib/ids';
import { academicReply } from '@/server/http/reply';


async function rolesFor(workspaceId: string) {
  const client = await serverSupabase();
  const {data:{user},error} = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) return null;
  return workspaceRoleOptions(client, user.id, user.email, workspaceId);
}

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  if (!workspaceIdPattern.test(workspaceId)) return academicReply({error:'Select your school workspace.'}, 400);
  try {
    const roles = await rolesFor(workspaceId);
    if (!roles) return academicReply({error:'Sign in with a verified email.'}, 401);
    if (!roles.length) return academicReply({error:'You do not have access to this school.'}, 403);
    return academicReply({roles});
  } catch {
    return academicReply({error:'Your workspace roles could not be loaded.'}, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'}, 403);
  const body = await request.json().catch(() => null);
  if (typeof body?.workspaceId !== 'string' || !workspaceIdPattern.test(body.workspaceId) ||
    typeof body.role !== 'string' || !body.role || body.role.length > 100) return academicReply({error:'Choose a workspace role.'}, 400);
  try {
    const {workspaceId,role} = body;
    const roles = await rolesFor(workspaceId);
    if (!roles) return academicReply({error:'Sign in with a verified email.'}, 401);
    if (!roles.includes(role)) return academicReply({error:'This role is not assigned to your account in this school.'}, 403);
    const isOwner = role === schoolAdminRole;
    const destination = isOwner ? '/workspace' : staffDestination(role);
    await selectAccountWorkspace({workspaceId,kind:isOwner?'owner':'staff',role,destination});
    return academicReply({destination});
  } catch {
    return academicReply({error:'Your workspace role could not be switched.'}, 503);
  }
}
