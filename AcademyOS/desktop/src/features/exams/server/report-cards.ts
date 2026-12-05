import 'server-only';
import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {escapeDocumentText as escape,privatePrintDocument} from '@/server/documents/print-document';
import {reportPage,reportPageSize,reportRoles,reportWindowLimit,type ReportAction,type ReportRun,
  type ReportSummary,type ReportView,type StudentReport} from '@/features/exams/lib/report-cards';
import {workspaceIdPattern,type WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {staffCampuses,staffMembership} from '@/server/tenancy/staff';

const actions:Record<ReportView,readonly ReportAction[]> = {exams:['draft','discard'],principal:['publish','withdraw'],director:[]};
const runFields = 'id,title,class_name,campus_name,school_name,academic_year,published_on,publisher_name,publisher_role,status,revision,student_count,withdrawal_reason,return_reason';

type StaffReports = {view:ReportView;workspaceId:string;userId:string;memberId:string;
  revision:number;state:WorkspaceRoleConfiguration;campusIds?:string[]};

export async function staffReports(workspaceId:string,view:ReportView):Promise<
  {scope:StaffReports;failure?:never}|{failure:ReturnType<typeof academicReply>;scope?:never}
> {
  if (!workspaceIdPattern.test(workspaceId)) return {failure:academicReply({error:'Choose a valid school.'},400)};
  const {data:{user},error} = await (await serverSupabase()).auth.getUser();
  if (error || !user?.email_confirmed_at)
    return {failure:academicReply({error:'Sign in with a verified account to see reports.'},401)};
  const access = await staffMembership(user.id,undefined,workspaceId,{email:user.email,requiredRole:reportRoles[view]});
  if (!access) return {failure:academicReply({error:'An active '+reportRoles[view]+' assignment is required.'},403)};
  return {scope:{view,workspaceId,userId:user.id,memberId:access.member.id,revision:access.workspace.revision,state:access.state,
    ...(view==='principal' ? {campusIds:staffCampuses(access.state,access.member.id).map(campus=>campus.id)} : {})}};
}

export function reportError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'This class already has a draft or published report with that title for the year.'},409);
  if (code==='42501') return academicReply({error:'This report is outside your approval assignment.'},403);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error)) return academicReply({error:'Report cards are waiting for the school database update.'},503);
  return academicReply({error:'Report cards could not be reached. Try again shortly.'},503);
}

function reportClasses(state:WorkspaceRoleConfiguration) {
  const campuses = new Set(state.campuses.map(campus=>campus.id));
  return (state.classes ?? []).filter(cls=>cls.campusId && campuses.has(cls.campusId) && cls.studentIds?.length)
    .map(cls=>({id:cls.id,name:schoolClassName(cls)}));
}

export async function readStaffReports(request:NextRequest,scope:StaffReports) {
  const params = request.nextUrl.searchParams;
  const page = reportPage(params);
  const id = params.get('report');
  const student = params.get('student');
  const pickClass = params.get('classId');
  if (page===null || id!==null&&!workspaceIdPattern.test(id) || student!==null&&(!student || student.length>64))
    return academicReply({error:'Choose a valid report, student or page.'},400);
  const admin = adminSupabase();
  const runs=()=>admin.from('academyos_report_runs');
  if (scope.view==='director' && !id) {
    const counts = await Promise.all(['draft','published'].map(status=>runs().select('id',{head:true,count:'exact'})
      .eq('workspace_id',scope.workspaceId).eq('status',status)));
    for (const count of counts) if (count.error) throw count.error;
    return academicReply({pending:counts[0].count ?? 0,published:counts[1].count ?? 0});
  }
  if (scope.campusIds?.length===0)
    return id ? academicReply({error:'This report is unavailable.'},404) : academicReply({reports:[],hasMore:false,campusMissing:true});

  if (pickClass!==null) {
    if (scope.view!=='exams' || !reportClasses(scope.state).some(cls=>cls.id===pickClass))
      return academicReply({error:'Choose a class from this school.'},400);
    const {data,error} = await admin.from('academyos_marks_windows').select('id,title,subject,max_score')
      .eq('workspace_id',scope.workspaceId).eq('class_id',pickClass).not('submitted_at','is',null)
      .gte('opens_on',scope.state.academic.start).lte('closes_on',scope.state.academic.end)
      .order('subject').order('opens_on',{ascending:false}).order('id').range(page*reportPageSize,page*reportPageSize+reportPageSize);
    if (error) throw error;
    return academicReply({windows:(data ?? []).slice(0,reportPageSize).map(({id,title,subject,max_score})=>({id,title,subject,maxScore:max_score})),
      hasMore:(data?.length ?? 0)>reportPageSize});
  }
  let query = runs().select(runFields).eq('workspace_id',scope.workspaceId);
  if (scope.campusIds) query = query.in('campus_id',scope.campusIds);
  if (id) {
    if (scope.view==='director') {
      const {data:run,error:runError} = await runs().select('campus_id').eq('workspace_id',scope.workspaceId).eq('id',id).maybeSingle();
      if (runError) throw runError;
      if (!run || !scope.state.campuses.some(campus=>campus.id===run.campus_id))
        return academicReply({error:'This report is unavailable.'},404);
      const {data:route,error:routeError} = await admin.from('academyos_approval_routes').select('campus_id')
        .eq('workspace_id',scope.workspaceId).eq('campus_id',run.campus_id).eq('workflow','report').eq('reviewer','Director').maybeSingle();
      if (routeError) throw routeError;
      if (!route) return academicReply({error:'This report is unavailable.'},404);
      query = query.eq('campus_id',run.campus_id);
    }
    const {data,error} = await query.eq('id',id).maybeSingle();
    if (error) throw error;
    if (!data) return academicReply({error:'This report is unavailable.'},404);
    const report = data as ReportRun;
    const cards = admin.from('academyos_report_cards');
    if (student!==null) {
      const {data:card,error:cardError} = await cards.select('student_name,admission_number,marks')
        .eq('run_id',id).eq('student_id',student).maybeSingle();
      if (cardError) throw cardError;
      if (!card) return academicReply({error:'This student is unavailable in this report.'},404);
      return academicReply({report,card:{studentName:card.student_name,admissionNumber:card.admission_number,marks:card.marks}});
    }
    const {data:students,error:rosterError} = await cards.select('student_id,student_name,admission_number')
      .eq('run_id',id).order('student_name').order('student_id').limit(1000);
    if (rosterError) throw rosterError;
    return academicReply({report,students:(students ?? []).map(row=>({
      studentId:row.student_id,studentName:row.student_name,admissionNumber:row.admission_number,
    }))});
  }

  const {data,error} = await query.order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(page*reportPageSize,page*reportPageSize+reportPageSize);
  if (error) throw error;
  return academicReply({reports:(data ?? []).slice(0,reportPageSize),hasMore:(data?.length ?? 0)>reportPageSize,
    ...(scope.view==='exams' ? {classes:reportClasses(scope.state),academicYear:scope.state.academic.name} : {})});
}

export async function writeStaffReport(scope:StaffReports,body:Record<string,unknown>) {
  const {id,revision,action,classId,windowIds} = body;
  if (typeof id!=='string' || !workspaceIdPattern.test(id) || typeof action!=='string' ||
      !actions[scope.view].includes(action as ReportAction) || typeof revision!=='number' || !Number.isInteger(revision) ||
      revision>2147483646 || (action==='draft'?revision!==0:revision<1))
    return academicReply({error:'Choose a valid report action.'},400);
  const title = typeof body.title==='string' ? body.title.trim() : '';
  const reason = typeof body.reason==='string' ? body.reason.trim() : '';
  if (action==='draft' && (title.length<3 || title.length>80 || title.includes('\0') ||
      typeof classId!=='string' || !reportClasses(scope.state).some(cls=>cls.id===classId) ||
      !Array.isArray(windowIds) || windowIds.length<1 || windowIds.length>reportWindowLimit ||
      new Set(windowIds).size!==windowIds.length || !windowIds.every(id=>typeof id==='string' && workspaceIdPattern.test(id))))
    return academicReply({error:'Enter a report title, class and up to sixteen submitted marks windows.'},400);
  if (action==='withdraw' && (reason.length<5 || reason.length>300 || reason.includes('\0')))
    return academicReply({error:'Enter a reason for withdrawing the report.'},400);
  const {error} = await adminSupabase().rpc('academyos_update_report_run',{
    p_workspace:scope.workspaceId,p_setup_revision:scope.revision,p_id:id,p_revision:revision,
    p_actor:scope.userId,p_role:reportRoles[scope.view],p_member:scope.memberId,p_action:action,
    p_values:{title,classId,windowIds,reason,today:academicToday(scope.state)},
  });
  return error ? reportError(error) : academicReply({saved:true});
}

export function printReport(report:ReportSummary,card:StudentReport) {
  const markRows = card.marks.map(mark=>`<tr><td>${escape(mark.subject)}</td><td>${escape(mark.assessment)}</td>
    <td>${mark.kind==='Score'?String(mark.score):escape(mark.kind)}</td><td>${mark.maxScore}</td></tr>`).join('');
  return privatePrintDocument(`<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width"><title>${escape(report.title)} · Report card</title><style>
  body{margin:auto;max-width:800px;padding:24px;color:#18181b;font:16px/1.5 system-ui,sans-serif}
  h1{margin:22px 0 0} h2{margin-bottom:6px} p{margin:0 0 10px} table{width:100%;border-collapse:collapse}
  th,td{border-bottom:1px solid #ccc;padding:8px;text-align:left;overflow-wrap:anywhere}
  tr{break-inside:avoid} thead{display:table-header-group} footer{margin-top:24px}
  @media(max-width:480px){body{padding:12px}table{font-size:.875rem}th,td{padding:5px}}
  @media print{body{padding:0}.print-help{display:none}}
  </style></head><body><p class="print-help">Use your browser’s Print command to print or save a PDF.</p>
  <main><header><strong>${escape(report.school_name)}</strong><p>${escape(report.campus_name)}</p></header>
  <h1>${escape(report.title)}</h1><p>${escape(report.class_name)} · ${escape(report.academic_year)}</p>
  <h2>${escape(card.studentName)}</h2><p>Admission number ${escape(card.admissionNumber)}</p>
  <table><thead><tr><th scope="col">Subject</th><th scope="col">Assessment</th><th scope="col">Result</th><th scope="col">Max marks</th></tr></thead>
  <tbody>${markRows}</tbody></table><footer>Published ${escape(report.published_on)} · Approved by ${escape(report.publisher_name)}, ${escape(report.publisher_role ?? 'Principal')}</footer>
  </main></body></html>`);
}
