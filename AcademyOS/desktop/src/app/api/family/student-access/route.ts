import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {verifiedAccountEmail} from '@/features/account/server/account-onboarding';
import {academicReply} from '@/server/http/reply';
import {routeFailure} from '@/server/http/failure';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern,isUuid} from '@/shared/lib/ids';

const unavailable = () => academicReply({error:'This student access request is unavailable.'},404);

function failure(error:unknown) {
  return routeFailure(error,[
    {code:'42501',reply:unavailable},
    {code:'40001',status:409,db:'only'},
  ],{missing:'Student access is waiting for the school database update.',unreachable:'Student access could not be reached. Try again shortly.'});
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
  if (!isUuid(link) || !isUuid(invite) || consent!==true)
    return academicReply({error:'Confirm consent for this student email.'},400);
  return consentRequest(link,invite);
}
