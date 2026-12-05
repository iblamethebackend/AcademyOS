import { tenantWriteCheck } from '@/features/admin/server/tenant-access';
import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {
  admissionActivityFilters,admissionAppointmentKinds,admissionAppointmentOutcomes,admissionDocumentKeys,admissionDocumentStatusLabels,admissionResponseChannels,admissionResponseDeadlineMs,admissionStages,
  type AdmissionBoard,type AdmissionDocumentChecklist,type AdmissionResponseMetrics,
  type AdmissionSection,type AdmissionStage,type AdmissionSummary,
} from '@/features/admissions/lib/admissions';
import {classSeats,schoolClassName} from '@/features/school-setup/lib/classes';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {admissionSiblingFlags} from '@/features/admissions/server/admission-sibling-priority';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const pageSize = 20;
const appointmentFields = 'id,kind,starts_at,location';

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
  const appointments = params.get('view')==='appointments';
  if (!workspaceIdPattern.test(workspaceId) || !Number.isInteger(page) || page<0 || page>10000 ||
      (stage!==null && !Object.hasOwn(admissionActivityFilters,stage) && !admissionStages.includes(stage as AdmissionStage)))
    return academicReply({error:'Choose a valid admissions view.'},400);
  try {
    const scope = await academicScope(workspaceId,director?'director':'admissions');
    if (scope.failure) return scope.failure;
    const asOf = new Date();
    const today = academicToday(scope.state,asOf);
    const timezone = academicTimezone(scope.state);
    if (appointments) {
      const time = new Intl.DateTimeFormat('en-GB',{
        timeZone:timezone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit',
      }).format(asOf);
      const schoolNow = today+'T'+time;
      const queue = scope.admin.from('academyos_admission_appointments')
        .select(`${appointmentFields},application:academyos_admissions!inner(id,student_name,grade,revision,stage)`)
        .eq('application.workspace_id',workspaceId).in('application.stage',['applied','interaction']).is('outcome',null);
      const {data,error} = await (params.get('period')==='outcomes_due'
        ? queue.lte('starts_at',schoolNow)
        : queue.gt('starts_at',schoolNow))
        .order('starts_at').order('id').range(page*pageSize,page*pageSize+pageSize);
      if (error) throw error;
      return academicReply({
        records:(data ?? []).slice(0,pageSize),hasMore:(data?.length ?? 0)>pageSize && page<10000,
      });
    }
    const campuses = new Map(scope.state.campuses.map(campus=>[campus.id,campus.name]));
    const classes:AdmissionSection[] = (scope.state.classes ?? []).map(cls=>({
      id:cls.id,name:schoolClassName(cls),grade:cls.grade,section:cls.section,stream:cls.stream ?? '',
      campusId:cls.campusId ?? '',campus:campuses.get(cls.campusId ?? '') ?? 'Unassigned campus',
      ...classSeats(cls),
    }));
    const asOfTime = asOf.toISOString();
    const responseCutoff = new Date(asOf.getTime()-admissionResponseDeadlineMs).toISOString();
    const totals = Promise.all([
      scope.admin.rpc('academyos_admissions_summary',{p_workspace:workspaceId,p_today:today}),
      scope.admin.rpc('academyos_admissions_response_metrics',{
        p_workspace:workspaceId,p_timezone:timezone,p_as_of:asOfTime,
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
      .select(`id,student_name,guardian_name,guardian_email,grade,source,stage,follow_up_on,receipt_reference,admission_number,revision,document_checklist,created_at,first_response_at,first_response_channel,appointments:academyos_admission_appointments(${appointmentFields},outcome,notes),offer:academyos_admission_offers(status,campus_id,decision_note,serial)`)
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
    const rows = (list.data ?? []).slice(0,pageSize);
    const priority = await admissionSiblingFlags(workspaceId,rows.map(row=>row.id));
    const result: AdmissionBoard = {
      summary,responseMetrics,today,timezone,responseCutoff,
      records:rows.map(({offer,...record})=>({
        ...record,siblingPriority:priority.get(record.id) ?? null,offer:Array.isArray(offer) ? offer[0] ?? null : offer ?? null,
      })),
      hasMore:(list.data?.length ?? 0)>pageSize && page<10000,
      grades:scope.state.academic.grades,classes,campuses:scope.state.campuses.map(({id,name})=>({id,name})),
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
  const appointment = action==='schedule_appointment' || action==='record_appointment_outcome';
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      (!appointment && !['create','advance','documents','first_response','follow_up','withdraw'].includes(action)) ||
      !Number.isInteger(revision) || revision>2147483646 ||
      (action==='create' ? revision!==0 : revision<1)) return academicReply({error:'Choose a valid admissions action.'},400);
  const form = body.values ?? {};
  const followUpOn = form.followUpOn || null;
  if ((action==='create' || action==='follow_up') && followUpOn!==null && (!validTaskDate(followUpOn) || followUpOn<'0001-01-01'))
    return academicReply({error:'Enter a valid follow-up date.'},400);

  try {
    const scope = await academicScope(workspaceId,'admissions');
    if (scope.failure) return scope.failure;
    if (appointment) {
      const {appointmentId,kind,startsAt} = form;
      const scheduling = action==='schedule_appointment';
      if (appointmentId!==undefined && (typeof appointmentId!=='string' || !workspaceIdPattern.test(appointmentId)))
        return academicReply({error:'Choose a valid appointment.'},400);
      if (!appointmentId && (typeof kind!=='string' || !Object.hasOwn(admissionAppointmentKinds,kind)))
        return academicReply({error:'Choose an interview or entrance test.'},400);
      const withTime = scheduling || !appointmentId;
      const location = withTime ? text(form.location ?? '',160) : undefined;
      if (withTime && (typeof startsAt!=='string' ||
        !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(startsAt) ||
        !validTaskDate(startsAt.slice(0,10)) || startsAt<'0001-01-01T00:00' || location===undefined))
        return academicReply({error:'Enter a valid date, time and location.'},400);
      const outcome:unknown = form.outcome;
      const notes = scheduling ? undefined : text(form.notes ?? '',1000);
      if (!scheduling && (typeof outcome!=='string' || !Object.hasOwn(admissionAppointmentOutcomes,outcome) || notes===undefined))
        return academicReply({error:'Choose an outcome and use at most 1,000 characters for notes.'},400);
      const {error} = await scope.admin.rpc('academyos_save_admission_appointment',{
        p_workspace:workspaceId,p_setup_revision:scope.revision,p_admission:id,p_revision:revision,
        p_actor:scope.userId,p_action:action,p_timezone:academicTimezone(scope.state),
        p_values:{appointmentId,kind:appointmentId?undefined:kind,startsAt:withTime?startsAt:undefined,
          location,outcome:scheduling?undefined:outcome,notes},
      });
      return error ? failure(error) : academicReply({saved:true});
    }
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
    // Admitting a student adds them to the register, which counts against the plan's student limit.
    const students = scope.state.students?.length ?? 0;
    const blocked = await tenantWriteCheck(workspaceId,{students},{students:students+(action==='advance'&&values.classId?1:0)});
    if (blocked) return academicReply({error:blocked.error,code:blocked.code},blocked.status);
    const {error} = await scope.admin.rpc('academyos_update_admission',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_id:id,p_revision:revision,p_actor:scope.userId,p_action:action,p_values:values,
    });
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
