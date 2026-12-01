import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/lib/academic-timetable';
import {
  admissionActivityFilters,admissionDocumentKeys,admissionDocumentStatusLabels,admissionResponseChannels,admissionResponseDeadlineMs,admissionStages,
  type AdmissionBoard,type AdmissionDocumentChecklist,type AdmissionResponseMetrics,
  type AdmissionSection,type AdmissionStage,type AdmissionSummary,
} from '@/lib/admissions';
import {classSeats,schoolClassName} from '@/lib/classes';
import {familyEmail} from '@/lib/family-portals';
import {isSameOrigin} from '@/lib/request-origin';
import {validTaskDate} from '@/lib/staff-tasks';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {workspaceIdPattern} from '@/lib/workspace-roles';

const pageSize = 20;

function failure(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'This admission number is already in use.'},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23514') return academicReply({error:'Check the admissions details.'},400);
  if (code==='PGRST202' || code==='PGRST205' || code==='42P01' || code==='42703')
    return academicReply({error:'Admissions is waiting for the school database update.'},503);
  return academicReply({error:'Admissions could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const stage = params.get('stage');
  const overdue = stage==='overdue_enquiries';
  const followUps = stage==='follow_ups_due';
  const page = Number(params.get('page') ?? '0');
  const director = params.get('view')==='director';
  if (!workspaceIdPattern.test(workspaceId) || !Number.isInteger(page) || page<0 || page>10000 ||
      (stage!==null && !Object.hasOwn(admissionActivityFilters,stage) && !admissionStages.includes(stage as AdmissionStage)))
    return academicReply({error:'Choose a valid admissions view.'},400);
  try {
    const scope = await academicScope(workspaceId,director?'director':'admissions');
    if (scope.failure) return scope.failure;
    const campuses = new Map(scope.state.campuses.map(campus=>[campus.id,campus.name]));
    const classes:AdmissionSection[] = (scope.state.classes ?? []).map(cls=>({
      id:cls.id,name:schoolClassName(cls),grade:cls.grade,section:cls.section,stream:cls.stream ?? '',
      campusId:cls.campusId ?? '',campus:campuses.get(cls.campusId ?? '') ?? 'Unassigned campus',
      ...classSeats(cls),
    }));
    const asOf = new Date();
    const today = academicToday(scope.state,asOf);
    const asOfTime = asOf.toISOString();
    const responseCutoff = new Date(asOf.getTime()-admissionResponseDeadlineMs).toISOString();
    const totals = Promise.all([
      scope.admin.rpc('academyos_admissions_summary',{p_workspace:workspaceId,p_today:today}),
      scope.admin.rpc('academyos_admissions_response_metrics',{
        p_workspace:workspaceId,p_timezone:academicTimezone(scope.state),p_as_of:asOfTime,
      }),
    ]).then(([rollup,metrics])=>{
      if (rollup.error) throw rollup.error;
      if (metrics.error) throw metrics.error;
      const {dayStartsAt,...responseMetrics} = metrics.data as AdmissionResponseMetrics & {dayStartsAt:string|null};
      return {dayStartsAt,summary:(rollup.data ?? []) as AdmissionSummary,responseMetrics};
    });
    if (director) {
      const {summary,responseMetrics} = await totals;
      return academicReply({summary,responseMetrics,classes});
    }

    let records = scope.admin.from('academyos_admissions')
      .select('id,student_name,guardian_name,guardian_email,grade,source,stage,follow_up_on,receipt_reference,admission_number,revision,document_checklist,created_at,first_response_at,first_response_channel')
      .eq('workspace_id',workspaceId);
    if (overdue) {
      records = records.eq('stage','enquiry').is('first_response_at',null).lte('created_at',responseCutoff);
    } else if (followUps) {
      records = records.lte('follow_up_on',today).not('stage','in','(admitted,withdrawn)').order('follow_up_on');
    } else if (stage==='new_today') {
      const {dayStartsAt} = await totals;
      records = records.gte('created_at',dayStartsAt ?? asOfTime).lte('created_at',asOfTime);
    } else if (stage) {
      records = records.eq('stage',stage);
    }
    const [{summary,responseMetrics},list] = await Promise.all([
      totals,records.order('created_at',{ascending:overdue}).order('id',{ascending:overdue})
        .range(page*pageSize,page*pageSize+pageSize),
    ]);
    if (list.error) throw list.error;
    const result: AdmissionBoard = {
      summary,responseMetrics,today,responseCutoff,
      records:(list.data ?? []).slice(0,pageSize),hasMore:(list.data?.length ?? 0)>pageSize && page<10000,
      grades:scope.state.academic.grades,classes,
    };
    return academicReply(result);
  } catch (error) {
    return failure(error);
  }
}

const text = (value:unknown,max:number,min=0) => {
  if (typeof value!=='string') return undefined;
  const trimmed = value.trim();
  return trimmed.length>=min && trimmed.length<=max && !trimmed.includes('\0') ? trimmed : undefined;
};

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,id,revision,action} = body ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      !['create','advance','documents','first_response','follow_up','withdraw'].includes(action) || !Number.isInteger(revision) || revision>2147483646 ||
      (action==='create' ? revision!==0 : revision<1)) return academicReply({error:'Choose a valid admissions action.'},400);
  const form = body.values ?? {};
  const followUpOn = form.followUpOn || null;
  if ((action==='create' || action==='follow_up') && followUpOn!==null && (!validTaskDate(followUpOn) || followUpOn<'0001-01-01'))
    return academicReply({error:'Enter a valid follow-up date.'},400);

  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    let values: Record<string,unknown> = {followUpOn};
    if (action==='create') {
      const studentName = text(form.studentName,120,2);
      const guardianName = text(form.guardianName,120,2);
      const email = familyEmail(form.email);
      const grade = text(form.grade,40,1);
      const source = text(form.source ?? '',80);
      if (!studentName || !guardianName || !email || !grade || source===undefined || !scope.state.academic.grades.includes(grade))
        return academicReply({error:'Enter the student’s name, guardian’s name, a valid contact email and the requested grade.'},400);
      values = {studentName,guardianName,email,grade,source,followUpOn};
    } else if (action==='documents') {
      const documentChecklist:AdmissionDocumentChecklist = {};
      for (const key of admissionDocumentKeys) {
        const status:unknown = form[key];
        if (typeof status!=='string' || !Object.hasOwn(admissionDocumentStatusLabels,status))
          return academicReply({error:'Choose a valid status for each admission document.'},400);
        if (status==='received' || status==='verified') documentChecklist[key] = status;
      }
      values = {documentChecklist};
    } else if (action==='first_response') {
      const channel:unknown = form.channel;
      if (typeof channel!=='string' || !Object.hasOwn(admissionResponseChannels,channel))
        return academicReply({error:'Choose how you first responded.'},400);
      values = {channel};
    } else if (action==='advance') {
      const receiptReference = text(form.receiptReference ?? '',100,3);
      const classId = text(form.classId ?? '',64,1);
      const admissionNumber = text(form.admissionNumber ?? '',64,1);
      if (form.receiptReference!==undefined && !receiptReference)
        return academicReply({error:'Enter a valid receipt reference from Finance.'},400);
      const seatCategory:unknown = form.seatCategory;
      if (seatCategory!==undefined && seatCategory!=='general' && seatCategory!=='rte')
        return academicReply({error:'Choose a valid admission seat type.'},400);
      values = {receiptReference,classId,admissionNumber,seatCategory};
    }
    const {error} = await scope.admin.rpc('academyos_update_admission',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_id:id,p_revision:revision,p_actor:scope.userId,p_action:action,p_values:values,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
