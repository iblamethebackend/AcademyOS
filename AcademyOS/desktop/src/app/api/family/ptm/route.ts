import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {ptmError} from '@/features/communications/server/parent-teacher-meetings';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

async function parentScope(link:string) {
  const {data:{user},error}=await (await serverSupabase()).auth.getUser();
  const email=familyEmail(user?.email);
  if (error||!user?.email_confirmed_at||!email)
    return {failure:academicReply({error:'Sign in with a verified email to book a meeting.'},401)};
  const [access]=await readFamilyLinks(user,link);
  if (!access?.choice.student||access.choice.role!=='guardian')
    return {failure:academicReply({error:'Choose an active parent link for this child.'},403)};
  return {state:access.state,args:{p_link:link,p_actor:user.id,p_email:email,p_revision:access.revision}};
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const link=params.get('link'),page=params.get('page')??'0';
  if (!isId(link)||!/^\d{1,5}$/.test(page)||Number(page)>10000)
    return academicReply({error:'Choose a valid child and meeting page.'},400);
  try {
    const scope=await parentScope(link);
    if (scope.failure) return scope.failure;
    const {data,error}=await adminSupabase().rpc('academyos_read_family_ptm_slots',{...scope.args,p_page:Number(page)});
    return error?ptmError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {return ptmError(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {link,id,action,expectedRevision}=payload??{};
  if (!isId(link)||!isId(id)||(action!=='book'&&action!=='cancel')||
      !Number.isInteger(expectedRevision)||expectedRevision<1||expectedRevision>2147483646)
    return academicReply({error:'Choose a valid meeting slot and action.'},400);
  try {
    const scope=await parentScope(link);
    if (scope.failure) return scope.failure;
    const {error}=await adminSupabase().rpc('academyos_change_family_ptm_booking',{
      ...scope.args,p_id:id,p_expected:expectedRevision,p_action:action,
    });
    return error?ptmError(error):academicReply({saved:true});
  } catch (error) {return ptmError(error)}
}
