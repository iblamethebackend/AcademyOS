import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import type {ConsentDecision} from '@/features/medical/lib/medical-camps';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(v:unknown):v is string=>typeof v==='string'&&workspaceIdPattern.test(v);
type ResponseInput={camp:string;campRevision:number;responseRevision:number;decision:ConsentDecision};

async function guardianConsent(link:string,response?:ResponseInput) {
  try {
    const {data:{user},error}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if(error||!user?.email_confirmed_at||!email)return academicReply({error:'Sign in with a verified guardian account.'},401);
    const scope={p_link:link,p_actor:user.id,p_email:email};
    const admin=adminSupabase();
    const result=response?await admin.rpc('academyos_set_guardian_camp_consent',{...scope,
      p_camp:response.camp,p_camp_revision:response.campRevision,p_expected:response.responseRevision,p_decision:response.decision,
    }):await admin.rpc('academyos_guardian_camp_consents',scope);
    if(result.error?.code==='40001')return academicReply({error:result.error.message},409);
    if(result.error)throw result.error;
    if(!result.data)return academicReply({error:'Camp consent is unavailable for this account.'},404);
    return academicReply(response?{saved:true}:result.data);
  } catch {return academicReply({error:'Camp consent could not be reached. Try again shortly.'},503)}
}

export async function GET(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link');
  return uuid(link)?guardianConsent(link):academicReply({error:'Choose a valid child account.'},400);
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {link,camp,campRevision,responseRevision,decision}=await request.json().catch(()=>null)??{};
  if(!uuid(link)||!uuid(camp)||!Number.isInteger(campRevision)||campRevision<1||campRevision>2147483647||
    !Number.isInteger(responseRevision)||responseRevision<0||responseRevision>=2147483647||
    (decision!=='approved'&&decision!=='declined'))return academicReply({error:'Choose a valid camp and response.'},400);
  return guardianConsent(link,{camp,campRevision,responseRevision,decision});
}
