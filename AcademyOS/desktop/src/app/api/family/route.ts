import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone,shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {familyEmail,familyNoticeArchiveFilters,type FamilyDay,type FamilyNoticeArchiveRows,type FamilyPeriod,type FamilyPortalNotice} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {schoolDate,validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {verifiedAccountEmail} from '@/features/account/server/account-onboarding';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function familyError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (familyStorageMissing(error)) return academicReply({error:'The family portal is waiting for the school database update.'},503);
  return academicReply({error:'The family portal could not be reached. Try again shortly.'},503);
}

async function verifiedIdentity() {
  const {data:{user},error} = await (await serverSupabase()).auth.getUser();
  return !error && user && familyEmail(verifiedAccountEmail(user)) ? user : null;
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get('link');
  if (id!==null && !workspaceIdPattern.test(id)) return academicReply({error:'Choose a valid student link.'},400);
  const archive = params.get('archive')==='1';
  const filters = archive ? familyNoticeArchiveFilters(params) : null;
  if (archive && (!id || !filters)) return academicReply({error:'Choose a valid student link and notice search.'},400);
  try {
    const user = await verifiedIdentity();
    if (!user) return academicReply({error:'Sign in with a verified email to open the family portal.'},401);
    const links = await readFamilyLinks(user,id ?? undefined);
    if (!id) return academicReply({choices:links.map(item=>item.choice)});
    const access = links[0];
    if (!access?.choice.student) return academicReply({error:'This student link is unavailable. Contact your school office.'},404);

    const {state,revision,classId} = access;
    if (filters) {
      const {data,error} = await adminSupabase().rpc('academyos_family_notice_archive',{
        p_link:id,p_user:user.id,p_email:familyEmail(user.email),p_revision:revision,
        p_query:filters.query,p_page:filters.page,
      });
      if (error) throw error;
      if (!data) return academicReply({error:'This student link changed. Reload the family portal.'},409);
      const {notices,hasMore} = data as FamilyNoticeArchiveRows<FamilyPortalNotice>;
      const zone = academicTimezone(state);
      return academicReply({hasMore,notices:notices.map(({publishedAt,...notice})=>({
        ...notice,date:schoolDate(zone,new Date(publishedAt)),
      }))});
    }
    const date = academicToday(state);
    const start = state.academic.start;
    const startDate = validTaskDate(start) && start<=date && start>=shiftSchoolDate(date,-370) ? start : date;
    const {data,error} = await adminSupabase().rpc('academyos_family_day',{
      p_link:id,p_user:user.id,p_email:familyEmail(user.email),p_revision:revision,
      p_class:classId,p_date:date,p_start:startDate,p_timezone:academicTimezone(state),
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This student link changed. Reload the family portal.'},409);
    const periodData = data as Omit<FamilyDay,'date'|'yearLabel'|'periods'> & {
      periods:(Omit<FamilyPeriod,'teacher'> & {teacherId:string})[];
    };
    const members = new Map(state.members.map(({id,name})=>[id,name]));
    const day:FamilyDay = {...periodData,date,yearLabel:startDate===start ? state.academic.name : '',
      periods:periodData.periods.map(({teacherId,...period})=>({...period,teacher:members.get(teacherId) ?? ''})),
    };
    return academicReply(day);
  } catch (error) {
    return familyError(error);
  }
}

async function recordNoticeReceipt(link:unknown,notice:unknown,action:'read'|'acknowledge') {
  if (typeof link!=='string' || !workspaceIdPattern.test(link) ||
      typeof notice!=='string' || !workspaceIdPattern.test(notice))
    return academicReply({error:'Choose a valid student link and notice.'},400);
  const unavailable=()=>academicReply({error:'This notice is unavailable for this student link.'},404);
  try {
    const user = await verifiedIdentity();
    if (!user) return academicReply({error:'Sign in with a verified email to continue.'},401);
    const [access] = await readFamilyLinks(user,link);
    if (!access?.choice.student) return unavailable();
    const {data,error} = await adminSupabase().rpc('academyos_record_family_notice_receipt',{
      p_workspace:access.link.workspace_id,p_revision:access.revision,p_link:link,p_user:user.id,
      p_email:familyEmail(user.email),p_notice:notice,p_action:action,
    });
    if (error?.code==='42501') return unavailable();
    return error ? familyError(error) : academicReply(data);
  } catch (error) {
    return familyError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const id = body?.link;
  if (body?.action==='read' || body?.action==='acknowledge') return recordNoticeReceipt(id,body.notice,body.action);
  if (typeof id!=='string' || !workspaceIdPattern.test(id) || body?.accepted!==true)
    return academicReply({error:'Confirm your use of the school portal.'},400);
  try {
    const user = await verifiedIdentity();
    if (!user) return academicReply({error:'Sign in with a verified email to continue.'},401);
    const [access] = await readFamilyLinks(user,id);
    if (!access) return academicReply({error:'This invitation is unavailable. Contact your school office.'},404);
    const {data,error} = await adminSupabase().rpc('academyos_accept_family_link',{
      p_id:id,p_workspace:access.link.workspace_id,p_revision:access.revision,p_user:user.id,p_email:familyEmail(user.email),
    });
    if (error) throw error;
    return data===true ? academicReply({accepted:true}) : academicReply({error:'This invitation could not be accepted.'},409);
  } catch (error) {
    return familyError(error);
  }
}
