import type {NextRequest} from 'next/server';
import type { State } from '@/features/school-setup/lib/model';
import { isSameOrigin } from '@/server/http/request-origin';
import { hasSetupFile, setupFileFolder, validSetupUpload, type SetupFileTarget } from '@/features/school-setup/lib/school-admin';
import { schoolFilesBucket } from '@/features/staff-shell/lib/staff-tasks';
import { adminSupabase } from '@/server/supabase/admin';
import { serverSupabase } from '@/server/supabase/server';
import { workspaceIdPattern } from '@/shared/lib/ids';
import { academicReply } from '@/server/http/reply';


async function ownedSetupFiles(workspaceId: string) {
  const client = await serverSupabase();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user?.email_confirmed_at) return { error: academicReply({ error: 'Sign in with a verified School Admin account.' }, 401) };
  const admin = adminSupabase();
  const { data, error } = await admin.from('academyos_workspaces').select('configuration')
    .eq('id', workspaceId).eq('owner_id', user.id).maybeSingle();
  if (error) throw error;
  if (!data) return { error: academicReply({ error: 'You do not have access to this school’s setup files.' }, 403) };
  return { state: data.configuration as State, files: admin.storage.from(schoolFilesBucket) };
}

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('path') ?? '';
  const workspaceId = path.split('/')[0];
  if (!workspaceIdPattern.test(workspaceId) || path.length > 300) return academicReply({ error: 'Choose a saved school file.' }, 400);
  try {
    const access = await ownedSetupFiles(workspaceId);
    if (access.error) return access.error;
    if (!hasSetupFile(access.state, path, workspaceId)) return academicReply({ error: 'The setup file is unavailable.' }, 404);
    const { data, error } = await access.files.createSignedUrl(path, 60);
    if (error) throw error;
    return academicReply({ url: data.signedUrl });
  } catch {
    return academicReply({ error: 'The school file could not be opened.' }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({ error: 'Invalid request origin.' }, 403);
  const body = await request.json().catch(() => null);
  if (typeof body?.workspaceId !== 'string' || !workspaceIdPattern.test(body.workspaceId) ||
    typeof body.name !== 'string' || typeof body.size !== 'number' || !Number.isInteger(body.size))
    return academicReply({ error: 'Check the school file and try again.' }, 400);
  const { workspaceId, name, size } = body;
  const target: SetupFileTarget | undefined = body.kind === 'logo' || body.kind === 'certificate'
    ? { kind: body.kind }
    : body.kind === 'campus' && typeof body.campusId === 'string' ? { kind: 'campus', campusId: body.campusId, newCampus: body.newCampus === true }
    : body.kind === 'member' && typeof body.memberId === 'string' ? { kind: 'member', memberId: body.memberId } : undefined;
  if (!target || !validSetupUpload(target, { name, size }))
    return academicReply({ error: 'Choose a supported file for school setup.' }, 400);
  try {
    const access = await ownedSetupFiles(workspaceId);
    if (access.error) return access.error;
    const folder = setupFileFolder(access.state, target);
    if (!folder) return academicReply({ error: 'Choose a valid school file target.' }, 400);
    const id = crypto.randomUUID();
    const path = workspaceId + '/' + folder + '/' + id + '.' + name.split('.').pop()!.toLowerCase();
    const { data, error } = await access.files.createSignedUploadUrl(path);
    if (error) throw error;
    return academicReply({ id, path, token: data.token });
  } catch {
    return academicReply({ error: 'The school file upload could not be prepared.' }, 503);
  }
}
