import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyNoticeArchiveFilters,familyNoticeAudienceLabels,type FamilyNoticeAdminView,type FamilyNoticeArchiveEntry,
  type FamilyNoticeArchiveRows,type FamilyNoticeAudience} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {schoolDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'An active Director assignment is required.'},403);
  if (code==='22023') return academicReply({error:message||'Check the notice and audience.'},400);
  if (code==='40001') return academicReply({error:message||'The school setup changed. Refresh and try again.'},409);
  if (familyStorageMissing(error)) return academicReply({error:'Family notices are waiting for the school database update.'},503);
  return academicReply({error:'Family notices could not be reached. Try again shortly.'},503);
}

type NoticeRows = Omit<FamilyNoticeAdminView,'notices'> & {
  notices:(Omit<FamilyNoticeAdminView['notices'][number],'date'> & {publishedAt:string})[];
};

type ArchiveRows = FamilyNoticeArchiveRows<Omit<FamilyNoticeArchiveEntry,'withdrawnDate'> & {withdrawnAt:string|null}> & {
  audiences:FamilyNoticeAudience[];
};

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const notice = params.get('notice');
  const page = params.get('page') ?? '0';
  if (!workspaceIdPattern.test(workspaceId)) return academicReply({error:'Choose a valid school.'},400);
  if (notice!==null && (!workspaceIdPattern.test(notice) || !/^\d{1,5}$/.test(page) || Number(page)>10000))
    return academicReply({error:'Choose a valid notice and receipts page.'},400);
  const archive = params.get('archive')==='1';
  const filters = archive ? familyNoticeArchiveFilters(params) : null;
  const status = params.get('status') ?? 'all';
  if (archive && (!filters || (status!=='all' && status!=='published' && status!=='withdrawn')))
    return academicReply({error:'Choose a valid search, notice status and page.'},400);
  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const args = {p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId};
    const zone = academicTimezone(scope.state);
    if (notice) {
      const {data,error} = await scope.admin.rpc('academyos_read_family_notice_receipts',{
        ...args,p_notice:notice,p_page:Number(page),
      });
      return error ? failure(error) : academicReply({...data,timezone:zone});
    }
    if (filters) {
      const {data,error} = await scope.admin.rpc('academyos_read_family_notice_archive',{
        ...args,p_query:filters.query,p_status:status,p_page:filters.page,
      });
      if (error) throw error;
      const result = data as ArchiveRows;
      return academicReply({...result,notices:result.notices.map(({publishedAt,withdrawnAt,...notice})=>({
        ...notice,date:schoolDate(zone,new Date(publishedAt)),
        withdrawnDate:withdrawnAt ? schoolDate(zone,new Date(withdrawnAt)) : null,
      }))});
    }
    const {data,error} = await scope.admin.rpc('academyos_read_family_notices',args);
    if (error) throw error;
    const result = data as NoticeRows;
    return academicReply({
      audiences:result.audiences,
      notices:result.notices.map(({publishedAt,...notice})=>({...notice,date:schoolDate(zone,new Date(publishedAt))})),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const values = await request.json().catch(()=>null);
  const {workspaceId,id,action} = values ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      (action!=='publish' && action!=='withdraw')) return academicReply({error:'Choose a valid school notice.'},400);

  const publishing = action==='publish';
  const title = publishing && typeof values.title==='string' ? values.title.trim() : null;
  const body = publishing && typeof values.body==='string' ? values.body.trim() : null;
  // The previous composer published school-wide notices without audience fields.
  const audienceKind = publishing && values.audienceKind===undefined ? 'school' : publishing ? values.audienceKind : null;
  const audienceKey = publishing ? values.audienceKey ?? null : null;
  if (publishing) {
    if (!title || title.length<3 || title.length>120 || !body || body.length>2000 || title.includes('\0') || body.includes('\0'))
      return academicReply({error:'Enter a notice title and message.'},400);
    if (typeof audienceKind!=='string' || !Object.hasOwn(familyNoticeAudienceLabels,audienceKind) ||
      (audienceKind==='school' ? audienceKey!==null : typeof audienceKey!=='string' ||
        !audienceKey || audienceKey.length>64 || audienceKey!==audienceKey.trim() || /[\u0000-\u001f\u007f]/.test(audienceKey)))
      return academicReply({error:'Choose a valid notice audience.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const args = {p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_title:title,p_body:body};
    const {error} = publishing && audienceKind==='department'
      ? await scope.admin.rpc('academyos_publish_department_notice',{...args,p_department:audienceKey})
      : await scope.admin.rpc('academyos_change_family_notice',{...args,p_action:action,p_kind:audienceKind,p_key:audienceKey});
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
