import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {verifiedAccountEmail} from '@/features/account/server/account-onboarding';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const unavailable = () => academicReply({error:'This student access request is unavailable.'},404);

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='42501') return unavailable();
  if (code==='40001' && message) return academicReply({error:message},409);
  if (familyStorageMissing(error)) return academicReply({error:'Student access is waiting for the school database update.'},503);
  return academicReply({error:'Student access could not be reached. Try again shortly.'},503);
}

async function consentRequest(link:string,invite?:string) {
  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    const email = familyEmail(verifiedAccountEmail(user));
    if (authError || !user || !email) return academicReply({error:'Sign in with a verified email to continue.'},401);
    const [access] = await readFamilyLinks(user,link);
    if (!access?.choice.student || access.link.role!=='guardian') return unavailable();

    const args = {p_workspace:access.link.workspace_id,p_revision:access.revision,p_link:link,p_actor:user.id,p_email:email};
    const admin = adminSupabase();
    if (invite) {
      const {error} = await admin.rpc('academyos_record_student_access_consent',{...args,p_invite:invite});
      return error ? failure(error) : academicReply({saved:true});
    }
    const {data,error} = await admin.rpc('academyos_read_student_access_consent',args);
    return error ? failure(error) : data ? academicReply(data) : unavailable();
  } catch (error) {
    return failure(error);
  }
}

export async function GET(request:NextRequest) {
  const link = request.nextUrl.searchParams.get('link') ?? '';
  if (!workspaceIdPattern.test(link)) return academicReply({error:'Choose a valid guardian link.'},400);
  return consentRequest(link);
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {link,invite,consent} = (await request.json().catch(()=>null)) ?? {};
  if (typeof link!=='string' || !workspaceIdPattern.test(link) || typeof invite!=='string' ||
      !workspaceIdPattern.test(invite) || consent!==true)
    return academicReply({error:'Confirm consent for this student email.'},400);
  return consentRequest(link,invite);
}
