import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {academicToday,academicTimezone,shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import type {AdmissionSummary} from '@/features/admissions/lib/admissions';
import {feeAmount,type FeeOverview} from '@/features/finance/lib/fees';
import {hrRole} from '@/features/hr/lib/hr';
import {transportRole} from '@/features/transport/lib/transport';
import type {MetricTone} from '@/shared/ui/workspace-data';
import type {WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {adminSupabase} from '@/server/supabase/admin';
import {staffCampuses} from '@/server/tenancy/staff';
import {readConfigurationFields,withConfiguration} from '@/server/tenancy/workspace-config';

/** One cell of the department summary strip (the `Metric` shape rendered by `SummaryStrip`). */
export type DepartmentMetric = {label:string;value:string|number;note:string;href:string;tone?:MetricTone};

/**
 * Who is asking. Only call this after the staff page has resolved the signed-in account through
 * `staffAccount` (accepted invitation + operational role in this workspace); `role` must be that resolved role.
 */
export type DepartmentScope = {workspaceId:string;memberId:string;userId:string;verified:boolean};

type School = {admin:SupabaseClient;state:WorkspaceRoleConfiguration;revision:number;campusIds:string[];today:string;
  scope:DepartmentScope};

export const departmentSummaryRoles = ['Library',transportRole,'Finance','Admissions',hrRole,'Examinations','Front office'] as const;

const warn = (count:number,tone:MetricTone='warning'):MetricTone => count>0 ? tone : 'neutral';
const plural = (count:number,one:string,many=one+'s') => count+' '+(count===1?one:many);

function counted(result:{count:number|null;error:unknown}) {
  if (result.error) throw result.error;
  return result.count ?? 0;
}

function rpcData<T>(result:{data:unknown;error:unknown}) {
  if (result.error) throw result.error;
  return result.data as T;
}

// Library circulation is school-wide (the module reads by workspace only).
async function library({admin,today,scope:{workspaceId}}:School):Promise<DepartmentMetric[]> {
  const loans = () => admin.from('academyos_library_loans').select('id',{count:'exact',head:true})
    .eq('workspace_id',workspaceId).is('returned_at',null);
  const [titles,onLoan,overdue,dueToday] = (await Promise.all([
    admin.from('academyos_library_books').select('id',{count:'exact',head:true}).eq('workspace_id',workspaceId),
    loans(),loans().lt('due_on',today),loans().eq('due_on',today),
  ])).map(counted);
  const href = '#library-circulation';
  return [
    {label:'Titles in catalogue',value:titles,note:'Books in the school library',href},
    {label:'Copies on loan',value:onLoan,note:'Issued and not yet returned',href},
    {label:'Overdue loans',value:overdue,note:overdue?'Past their due date':'Nothing overdue',href,tone:warn(overdue,'critical')},
    {label:'Returns due today',value:dueToday,note:'Due back '+today,href},
  ];
}

// Finance reads the school-wide fee totals RPC the director overview uses.
async function finance({admin,state,today,scope:{workspaceId}}:School):Promise<DepartmentMetric[]> {
  const rows = rpcData<FeeOverview[]|null>(await admin.rpc('academyos_fee_totals',{
    p_workspace:workspaceId,p_student:null,p_today:today,p_zone:academicTimezone(state),
  }));
  const totals = rows?.[0];
  if (!totals) throw new Error('Fee totals are unavailable.');
  const href = '#staff-fees', amount = (paise:number) => feeAmount(Number(paise) || 0);
  const overdue = Number(totals.overdue) || 0;
  return [
    {label:'Collected this month',value:amount(totals.collected_month),note:'Receipts since the 1st, net of reversals',href},
    {label:'Outstanding dues',value:amount(totals.outstanding),note:'Charged but not yet paid',href},
    {label:'Overdue dues',value:amount(overdue),note:overdue?'Past the charge due date':'Nothing overdue',href,tone:warn(overdue,'critical')},
    {label:'Collected today',value:amount(totals.collected_today),note:'Receipts recorded '+today,href},
  ];
}

// Admissions reads the same school-wide stage rollup as the enquiry pipeline.
async function admissionCounts({admin,today,scope:{workspaceId}}:School) {
  const summary = rpcData<AdmissionSummary|null>(await admin.rpc('academyos_admissions_summary',{p_workspace:workspaceId,p_today:today})) ?? [];
  const stage = (name:string) => summary.find(item=>item.stage===name)?.total ?? 0;
  return {stage,due:summary.reduce((total,item)=>total+item.due,0)};
}

async function admissions(school:School):Promise<DepartmentMetric[]> {
  const {stage,due} = await admissionCounts(school);
  const href = '#staff-admissions';
  return [
    {label:'Open enquiries',value:stage('enquiry'),note:'Families yet to apply',href},
    {label:'Applications in progress',value:stage('applied')+stage('interaction'),note:'Applied or at interaction',href},
    {label:'Offers awaiting acceptance',value:stage('offered'),note:plural(stage('fee_verified'),'fee verified','fee verified')+', awaiting admission',href},
    {label:'Follow-ups due',value:due,note:due?'Due today or earlier':'No follow-ups due',href,tone:warn(due)},
  ];
}

// Transport registers, trips and incidents are limited to the member's campuses (inChargeId / staffIds).
async function transport({admin,campusIds,today,scope:{workspaceId}}:School):Promise<DepartmentMetric[]> {
  const count = (table:string) => admin.from(table).select('id',{count:'exact',head:true})
    .eq('workspace_id',workspaceId).in('campus_id',campusIds);
  const [routes,vehicles,trips,incidents,urgent] = (await Promise.all([
    count('academyos_transport_routes').eq('active',true),
    count('academyos_transport_vehicles').eq('active',true),
    count('academyos_transport_trips').eq('service_on',today),
    count('academyos_transport_incidents').is('acknowledged_at',null),
    count('academyos_transport_incidents').is('acknowledged_at',null).eq('severity','urgent'),
  ])).map(counted);
  const href = '#transport-register';
  return [
    {label:'Active routes',value:routes,note:plural(campusIds.length,'campus','campuses'),href},
    {label:'Active vehicles',value:vehicles,note:'In service on the vehicle register',href},
    {label:'Trips today',value:trips,note:'Pickup and drop-off runs started '+today,href},
    {label:'Open incidents',value:incidents,note:incidents?plural(urgent,'urgent','urgent')+', awaiting acknowledgement':'No open incidents',
      href,tone:urgent?'critical':warn(incidents)},
  ];
}

// HR register, leave, recruitment and onboarding are limited to the member's campuses.
async function hr({admin,state,campusIds,scope:{workspaceId}}:School):Promise<DepartmentMetric[]> {
  const campuses = state.campuses.filter(campus=>campusIds.includes(campus.id));
  const staff = state.members.filter(member=>member.status==='Active' &&
    campuses.some(campus=>campus.inChargeId===member.id || campus.staffIds?.includes(member.id))).length;
  const [leave,vacancies,hires] = await Promise.all([
    admin.from('academyos_hr_leave_requests').select('id',{count:'exact',head:true})
      .eq('workspace_id',workspaceId).in('campus_id',campusIds).eq('status','pending'),
    admin.from('academyos_hr_vacancies').select('id',{count:'exact',head:true})
      .eq('workspace_id',workspaceId).in('campus_id',campusIds).eq('open',true),
    admin.from('academyos_hr_candidates').select('id,vacancy:academyos_hr_vacancies!inner(campus_id)')
      .eq('workspace_id',workspaceId).eq('stage','hired').in('vacancy.campus_id',campusIds).limit(1000),
  ]);
  if (hires.error) throw hires.error;
  const hired = (hires.data ?? []).map(row=>row.id as string);
  let complete = 0;
  if (hired.length) {
    const {data,error} = await admin.from('academyos_hr_onboarding').select('joining_on,paperwork,checks,induction')
      .eq('workspace_id',workspaceId).in('candidate_id',hired);
    if (error) throw error;
    complete = (data ?? []).filter(row=>row.joining_on && row.paperwork && row.checks && row.induction).length;
  }
  const pending = counted(leave), onboarding = hired.length-complete;
  return [
    {label:'Active staff',value:staff,note:'On your campus staff register',href:'#hr-register'},
    {label:'Pending leave requests',value:pending,note:pending?'Awaiting a decision':'No requests waiting',href:'#hr-leave',tone:warn(pending)},
    {label:'Open vacancies',value:counted(vacancies),note:'Accepting candidates',href:'#hr-recruitment'},
    {label:'Onboarding in progress',value:onboarding,note:'Hires with steps still open',href:'#hr-onboarding'},
  ];
}

// Exam sessions are only readable through the datesheet RPC (campus-scoped); report runs are school-wide for Examinations.
async function examinations({admin,revision,today,scope:{workspaceId,memberId,userId}}:School):Promise<DepartmentMetric[]> {
  const datesheet = async () => {
    let upcoming = 0, drafts = 0;
    for (let page=0; page<10; page++) {
      const data = rpcData<{exams:{status:string}[];hasMore:boolean}>(await admin.rpc('academyos_read_exam_datesheet',{
        p_workspace:workspaceId,p_revision:revision,p_actor:userId,p_member:memberId,
        p_today:today,p_period:'upcoming',p_campus:null,p_page:page,
      }));
      upcoming += data.exams.length;
      drafts += data.exams.filter(exam=>exam.status==='draft').length;
      if (!data.hasMore) return {upcoming,drafts,capped:false};
    }
    return {upcoming,drafts,capped:true};
  };
  const runs = (status:string) => admin.from('academyos_report_runs').select('id',{count:'exact',head:true})
    .eq('workspace_id',workspaceId).eq('status',status);
  const [exams,pending,published] = await Promise.all([datesheet(),runs('draft'),runs('published')]);
  const shown = (count:number) => exams.capped ? count+'+' : count;
  return [
    {label:'Upcoming exams',value:shown(exams.upcoming),note:'Next 14 days, to '+shiftSchoolDate(today,13),href:'#exam-datesheets'},
    {label:'Exams still in draft',value:shown(exams.drafts),note:exams.drafts?'Not yet published to families':'All upcoming exams published',
      href:'#exam-datesheets',tone:warn(exams.drafts)},
    {label:'Report cards awaiting approval',value:counted(pending),note:'Drafts sent to the principal',href:'#staff-report-cards'},
    {label:'Report cards published',value:counted(published),note:'Visible to families',href:'#staff-report-cards'},
  ];
}

// Visitor log and mail register are only readable through their per-campus RPCs.
async function frontOffice(school:School):Promise<DepartmentMetric[]> {
  const {admin,revision,campusIds,scope:{workspaceId,memberId,userId}} = school;
  const args = {p_workspace:workspaceId,p_revision:revision,p_actor:userId,p_member:memberId};
  const [visitors,mail,enquiries] = await Promise.all([
    Promise.all(campusIds.map(async campus=>rpcData<{activeCount:number}>(await admin.rpc('academyos_read_visitor_log',{
      ...args,p_campus:campus,p_history:false,p_page:0,
    })).activeCount)),
    Promise.all(campusIds.map(async campus=>rpcData<{pendingCount:number;overdueCount:number}>(await admin.rpc('academyos_read_front_office_mail',{
      ...args,p_campus:campus,p_direction:'all',p_follow_up:'pending',p_query:'',p_page:0,
    })))),
    admissionCounts(school),
  ]);
  const onSite = visitors.reduce((total,count)=>total+Number(count),0);
  const pending = mail.reduce((total,item)=>total+Number(item.pendingCount),0);
  const overdue = mail.reduce((total,item)=>total+Number(item.overdueCount),0);
  const open = enquiries.stage('enquiry');
  return [
    {label:'Visitors on site',value:onSite,note:onSite?'Checked in, not yet checked out':'No visitors on site',href:'#staff-visitors'},
    {label:'Mail follow-ups open',value:pending,note:'Inward and dispatch items to action',href:'#staff-mail-register'},
    {label:'Mail follow-ups overdue',value:overdue,note:overdue?'Past their follow-up date':'Nothing overdue',href:'#staff-mail-register',tone:warn(overdue,'critical')},
    {label:'Open enquiries',value:open,note:plural(enquiries.due,'follow-up')+' due',href:'#staff-admissions',tone:warn(enquiries.due)},
  ];
}

const readers:Record<(typeof departmentSummaryRoles)[number],(school:School)=>Promise<DepartmentMetric[]>> = {
  Library:library,[transportRole]:transport,Finance:finance,Admissions:admissions,[hrRole]:hr,Examinations:examinations,'Front office':frontOffice,
};

/**
 * Department numbers for the staff dashboard summary strip. Returns `null` (keep the generic strip) for other roles,
 * unverified accounts, or when any read fails, so a slow or broken module never breaks the page.
 */
export async function departmentSummary(role:string,scope:DepartmentScope):Promise<DepartmentMetric[]|null> {
  const reader = Object.hasOwn(readers,role) ? readers[role as keyof typeof readers] : undefined;
  if (!reader || !scope.verified) return null;
  try {
    const admin = adminSupabase();
    const {data:row,error} = await readConfigurationFields(field=>admin.from('academyos_workspaces').select(`id,revision,${field}`).eq('id',scope.workspaceId).maybeSingle());
    if (error || !row) return null;
    const data = await withConfiguration(row as {id:string;revision:number;configuration_hash?:string|null;configuration?:unknown});
    if (!data) return null;
    const state = data.configuration as WorkspaceRoleConfiguration;
    if (!state.members?.some(member=>member.id===scope.memberId)) return null;
    const campusIds = staffCampuses(state,scope.memberId).map(campus=>campus.id);
    return await reader({admin,state,revision:data.revision as number,campusIds,today:academicToday(state),scope});
  } catch (error) {
    console.error('Department summary unavailable for '+role,error);
    return null;
  }
}
