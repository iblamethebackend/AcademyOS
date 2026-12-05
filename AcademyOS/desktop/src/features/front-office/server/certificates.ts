import 'server-only';
import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {
  certificateActions,certificateKinds,certificateRoles,certificateSerial,
  type CertificateAction,type CertificateKind,type CertificateQueue,type CertificateRecord,type CertificateStaffView,
  type ClassCertificateQueue,type ClassCertificateReview,type StudentIdCard,
} from '@/features/front-office/lib/certificates';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {escapeDocumentText as escapeHtml,privatePrintDocument} from '@/server/documents/print-document';
import {schoolDate,validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import type {WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {staffCampuses,staffMembership} from '@/server/tenancy/staff';

type CertificateScope = {
  view:CertificateStaffView|'guardian'; role:typeof certificateRoles[CertificateStaffView]|'guardian';
  workspace:string; state:WorkspaceRoleConfiguration; revision:number; userId:string;
  member?:string; campusIds?:string[]; officeCampusIds?:string[]; guardian?:{link:string;student:string;email:string};
};
type CertificateRow = {
  id:string; campus_id:string; student_label:string; admission_number:string; kind:CertificateKind; note:string;
  status:'requested'|'approved'|'declined'|'issued'|'cancelled'; revision:number; requested_at:string;
  finance_at:string|null; library_at:string|null; approver:string|null; approver_role:'Principal'|'Director'; decision_note:string|null;
  issued_on:string|null; serial:number|null; class_review:ClassCertificateReview|null; class_review_note?:string|null;
};
type IssuedCertificate = {kind:CertificateKind; serial:number; issued_on:string; departure_on:string|null; approver:string; approver_role:'Principal'|'Director';
  document:{school:string;campus:string;name:string;grade:string;admissionNo:string;schoolYear:string}};
type StudentIdCardDocument = Pick<IssuedCertificate,'serial'|'issued_on'|'document'>;

export async function certificateScope(workspaceOrLink:string,view:CertificateScope['view']):Promise<
  {scope:CertificateScope; failure?:never}|{failure:ReturnType<typeof academicReply>; scope?:never}
> {
  if (!workspaceIdPattern.test(workspaceOrLink)) return {failure:academicReply({error:'Choose a valid school or student.'},400)};
  const {data:{user},error} = await (await serverSupabase()).auth.getUser();
  if (error || !user?.email_confirmed_at)
    return {failure:academicReply({error:'Sign in with a verified account to see certificates.'},401)};
  if (view==='guardian') {
    const email = familyEmail(user.email);
    const [access] = email ? await readFamilyLinks(user,workspaceOrLink) : [];
    if (!access?.choice.student || access.link.role!=='guardian')
      return {failure:academicReply({error:'Certificate requests are unavailable for this account.'},404)};
    return {scope:{view,role:'guardian',workspace:access.link.workspace_id,state:access.state,revision:access.revision,
      userId:user.id,guardian:{link:access.link.id,student:access.link.student_id,email}}};
  }
  const role = certificateRoles[view];
  const access = await staffMembership(user.id,undefined,workspaceOrLink,{email:user.email,requiredRole:role});
  if (!access) return {failure:academicReply({error:'An active '+role+' assignment is required for this view.'},403)};
  const assignments = view==='principal' || view==='office'
    ? staffCampuses(access.state,access.member.id).map(campus=>campus.id) : undefined;
  return {scope:{view,role,workspace:workspaceOrLink,state:access.state,revision:access.workspace.revision,
    userId:user.id,member:access.member.id,campusIds:view==='principal'?assignments:undefined,
    officeCampusIds:view==='office'?assignments:undefined}};
}

export function certificateError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'An open request for this certificate already exists. Reload the register.'},409);
  if (code==='42501') return academicReply({error:'This request is outside your approval assignment.'},403);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error) || code==='42703' || code==='PGRST204')
    return academicReply({error:'Certificates are waiting for the school database update.'},503);
  return academicReply({error:'Certificates could not be reached. Try again shortly.'},503);
}

export async function readStudentIdCard(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const link = params.get('link') ?? '';
  const print = params.get('print');
  if (!workspaceIdPattern.test(link) || (print!==null && print!=='1'))
    return academicReply({error:'Choose a valid student ID card.'},400);

  const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
  const email = familyEmail(user?.email);
  if (authError || !user?.email_confirmed_at || !email)
    return academicReply({error:'Sign in with a verified student account to see your ID card.'},401);
  const [access] = await readFamilyLinks(user,link);
  if (!access?.choice.student || access.link.role!=='student')
    return academicReply({error:'This student ID card is unavailable.'},404);

  const {data,error} = await adminSupabase().rpc('academyos_read_student_id_card',{
    p_link:link,p_user:user.id,p_email:email,p_revision:access.revision,
  });
  if (error) throw error;
  const result = data as {card:StudentIdCardDocument|null}|null;
  if (!result || (print && !result.card))
    return academicReply({error:'This student ID card is unavailable.'},404);
  const card = result.card;
  if (print && card) return printStudentIdCard(card);
  const summary:StudentIdCard|null = card
    ? {serial:certificateSerial('id_card',card.serial),issuedOn:card.issued_on}
    : null;
  return academicReply({card:summary});
}

const pageSize = 20;
const table = ()=>adminSupabase().from('academyos_certificates');
const fieldList = 'id,campus_id,student_label,admission_number,kind,status,revision,requested_at,finance_at,library_at,issued_on,serial,class_review';

type ClassCertificateRow = Pick<CertificateRow,'id'|'student_label'|'admission_number'|'kind'|'note'|'revision'|'requested_at'> & {
  class_review:ClassCertificateReview; class_review_note:string|null;
};

async function classCertificateScope(workspace:unknown,classId:unknown) {
  if (typeof workspace!=='string' || !workspaceIdPattern.test(workspace) ||
      typeof classId!=='string' || !classId || classId.length>64) {
    return {failure:academicReply({error:'Choose a valid class.'},400)};
  }
  const scope = await academicScope(workspace,'teacher');
  if (scope.failure) return {failure:scope.failure};
  return {admin:scope.admin,state:scope.state,args:{
    p_workspace:workspace,p_setup_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_class:classId,
  }};
}

export async function readClassCertificates(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const page = Number(params.get('page') ?? '0');
  const view = params.get('review') ?? 'pending';
  if (!Number.isInteger(page) || page<0 || page>10000 || (view!=='pending' && view!=='reviewed')) {
    return academicReply({error:'Choose a valid certificate requests page.'},400);
  }
  try {
    const scope = await classCertificateScope(params.get('workspaceId'),params.get('classId'));
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_class_certificates',{
      ...scope.args,p_reviewed:view==='reviewed',p_page:page,
    });
    if (error) return certificateError(error);
    const query = data as {records:ClassCertificateRow[]; hasMore:boolean};
    const zone = academicTimezone(scope.state);
    const result:ClassCertificateQueue = {hasMore:query.hasMore,records:query.records.map(row=>({
      id:row.id,kind:row.kind,revision:row.revision,student:row.student_label,admissionNo:row.admission_number,
      requestedOn:schoolDate(zone,new Date(row.requested_at)),note:row.note,
      classReview:row.class_review,classReviewNote:row.class_review_note,
    }))};
    return academicReply(result);
  } catch (error) {
    return certificateError(error);
  }
}

export async function reviewClassCertificate(request:NextRequest) {
  const {workspaceId,classId,id,revision,decision,note} = (await request.json().catch(()=>null)) ?? {};
  const text = typeof note==='string' ? note.trim() : '';
  if (typeof id!=='string' || !workspaceIdPattern.test(id) ||
      !Number.isInteger(revision) || revision<1 || revision>2147483646 ||
      (decision!=='approved' && decision!=='declined') || (note!=null && typeof note!=='string') ||
      text.length>300 || text.includes('\0')) {
    return academicReply({error:'Choose a valid decision and keep the note within 300 characters.'},400);
  }
  try {
    const scope = await classCertificateScope(workspaceId,classId);
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_review_class_certificate',{
      ...scope.args,p_id:id,p_revision:revision,p_decision:decision,p_note:text || null,
    });
    return error ? certificateError(error) : academicReply({saved:true});
  } catch (error) {
    return certificateError(error);
  }
}

export async function readCertificateQueue(request:NextRequest,scope:CertificateScope) {
  const params = request.nextUrl.searchParams;
  const id = params.get('print');
  // Front Office has a school-wide certificate register. Student ID cards are campus-scoped.
  const officeCardFilter = scope.officeCampusIds?.length
    ? 'kind.neq.id_card,campus_id.in.('+scope.officeCampusIds.map(campus=>JSON.stringify(campus)).join(',')+')'
    : scope.officeCampusIds ? 'kind.neq.id_card' : undefined;
  const page = Number(params.get('page') ?? '0');
  if (id!==null) {
    if (!workspaceIdPattern.test(id) || !['office','principal','guardian'].includes(scope.view) || scope.campusIds?.length===0)
      return academicReply({error:'This certificate is unavailable.'},404);
    let query = table().select('kind,serial,issued_on,departure_on,approver,approver_role,document')
      .eq('workspace_id',scope.workspace).eq('id',id).eq('status','issued');
    if (scope.guardian) query = query.eq('student_id',scope.guardian.student).neq('kind','id_card');
    if (scope.campusIds) query = query.in('campus_id',scope.campusIds);
    if (officeCardFilter) query = query.or(officeCardFilter);
    const {data,error} = await query.maybeSingle();
    if (error) throw error;
    return data ? printCertificate(data as IssuedCertificate) : academicReply({error:'This certificate is unavailable.'},404);
  }
  if (!Number.isInteger(page) || page<0 || page>10000) return academicReply({error:'Choose a valid page.'},400);
  if (scope.view==='director') {
    const {count,error} = await table().select('id',{head:true,count:'exact'}).eq('workspace_id',scope.workspace)
      .in('status',['requested','approved']);
    if (error) throw error;
    return academicReply({pending:count ?? 0});
  }
  const today = academicToday(scope.state);
  const result:CertificateQueue = {
    records:[],hasMore:false,today,
    ...(scope.view==='office' ? {students:scope.state.students.map(({id,name,admissionNo})=>({id,name,admissionNo}))} : {}),
  };
  if (scope.campusIds?.length===0) return academicReply({...result,campusMissing:true});
  let query = table().select(fieldList+(scope.view==='office'||scope.view==='principal'
    ?',note,approver,approver_role,decision_note,class_review_note':scope.guardian?',decision_note,class_review_note':''))
    .eq('workspace_id',scope.workspace);
  if (scope.guardian) query = query.eq('student_id',scope.guardian.student).neq('kind','id_card');
  if (scope.campusIds) query = query.in('campus_id',scope.campusIds);
  if (officeCardFilter) query = query.or(officeCardFilter);
  if (scope.view==='finance') query = query.eq('status','requested').is('finance_at',null);
  if (scope.view==='library') query = query.eq('status','requested').is('library_at',null);
  if (scope.view==='finance' || scope.view==='library')
    query = query.neq('kind','id_card').or('class_review.is.null,class_review.eq.approved');
  const {data,error} = await query.order('requested_at',{ascending:false}).order('id',{ascending:false})
    .range(page*pageSize,page*pageSize+pageSize);
  if (error) throw error;
  const zone = academicTimezone(scope.state);
  const records = (data ?? []) as unknown as CertificateRow[];
  result.hasMore = records.length>pageSize;
  result.records = records.slice(0,pageSize).map((row):CertificateRecord=>({
    id:row.id,kind:row.kind,revision:row.revision,
    stage:row.class_review==='declined' ? 'teacher_declined' : row.status!=='requested' ? row.status
      : row.class_review==='pending' ? 'teacher_review' : row.kind==='id_card'||(row.finance_at&&row.library_at)?'approval':'clearance',
    classReview:row.class_review,classReviewNote:row.class_review_note,
    ...(scope.guardian ? {} : {student:row.student_label,admissionNo:row.admission_number,
      campus:scope.state.campuses.find(campus=>campus.id===row.campus_id)?.name}),
    requestedOn:schoolDate(zone,new Date(row.requested_at)),issuedOn:row.issued_on,
    serial:row.serial===null ? null : certificateSerial(row.kind,row.serial),
    finance:!!row.finance_at,library:!!row.library_at,note:row.note,
    approver:row.approver,approverRole:row.approver_role,decisionNote:row.decision_note,
  }));
  return academicReply(result);
}

export async function writeCertificate(scope:CertificateScope,body:Record<string,unknown>) {
  const {id,revision,action,kind,studentId,departureOn} = body;
  if (typeof id!=='string' || !workspaceIdPattern.test(id) || typeof action!=='string' ||
      !certificateActions[scope.view].includes(action as CertificateAction) || typeof revision!=='number' ||
      !Number.isInteger(revision) || revision>2147483646 || (action==='request' ? revision!==0 : revision<1))
    return academicReply({error:'Choose a valid certificate action.'},400);
  const note = typeof body.note==='string' ? body.note.trim() : '';
  if (note.includes('\0') || note.length>300 || action==='decline' && note.length<5)
    return academicReply({error:'Enter a brief note of up to 300 characters.'},400);
  if (action==='request' && (typeof kind!=='string' || !Object.hasOwn(certificateKinds,kind) ||
      (!scope.guardian && (typeof studentId!=='string' || !scope.state.students.some(student=>student.id===studentId)))))
    return academicReply({error:'Choose a student and certificate type.'},400);
  if (action==='request' && kind==='id_card' && scope.view!=='office')
    return academicReply({error:'Only Front Office can request a student ID card.'},403);
  if (scope.officeCampusIds && action==='request' && kind==='id_card') {
    const {data,error} = await adminSupabase().rpc('academyos_certificate_campus',{
      p_config:scope.state,p_student:studentId,
    });
    if (error) throw error;
    if (!data || !scope.officeCampusIds.includes(data.id))
      return academicReply({error:'Choose a student at one of your assigned campuses.'},403);
  }
  if (scope.officeCampusIds && (action==='issue' || action==='cancel')) {
    const {data,error} = await table().select('kind,campus_id').eq('workspace_id',scope.workspace).eq('id',id).maybeSingle();
    if (error) throw error;
    if (!data) return academicReply({error:'This certificate request changed. Reload the register and try again.'},409);
    if (data.kind==='id_card' && !scope.officeCampusIds.includes(data.campus_id))
      return academicReply({error:'This student ID card is unavailable.'},404);
  }
  if (action==='issue' && departureOn && (!validTaskDate(departureOn) || departureOn<'0001-01-01'))
    return academicReply({error:'Choose a valid leaving date.'},400);
  const {error} = await adminSupabase().rpc('academyos_update_certificate',{
    p_workspace:scope.workspace,p_setup_revision:scope.revision,p_id:id,p_revision:revision,
    p_actor:scope.userId,p_role:scope.role,p_member:scope.member ?? null,p_action:action,
    p_values:{kind,studentId,note,departureOn:departureOn||null,today:academicToday(scope.state),
      link:scope.guardian?.link,email:scope.guardian?.email},
  });
  return error ? certificateError(error) : academicReply({saved:true});
}

const certificateDescriptions: Record<Exclude<CertificateKind,'id_card'>,string> = {
  transfer:'This certifies that the student shown below attended this school and left on the date recorded.',
  bonafide:'This certifies that the student shown below is enrolled at this school for the academic year stated.',
  character:'This certifies that, according to the school’s records, the student named below demonstrated good conduct during their time at this school.',
};

function printCertificate(record:IssuedCertificate) {
  if (record.kind==='id_card') return printStudentIdCard(record);
  const {school,campus,name,grade,admissionNo,schoolYear} = record.document;
  const title = certificateKinds[record.kind];
  const serial = certificateSerial(record.kind,record.serial);
  const leaving = record.departure_on ? '<dt>Leaving date</dt><dd>'+escapeHtml(record.departure_on)+'</dd>' : '';
  const description = certificateDescriptions[record.kind];
  return privatePrintDocument(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  <title>${title} · ${serial}</title><style>
  body{margin:0 auto;padding:28px;max-width:720px;font:16px/1.55 system-ui,sans-serif;color:#18181b}
  main{padding:clamp(18px,5vw,50px);border:1px solid #787880} h1{font-size:2rem;margin:28px 0 6px}
  header p,p{margin:0 0 12px} small,dt{color:#50505b} dl{display:grid;grid-template-columns:minmax(95px,1fr) minmax(0,2fr);gap:8px 16px}
  dd{margin:0;overflow-wrap:anywhere} footer{border-top:1px solid #787880;padding-top:14px;margin-top:32px}
  @media print{body{padding:0} .print-help{display:none} main{break-inside:avoid}}
  </style></head><body><p class="print-help">Use your browser’s Print command to print or save a PDF.</p>
  <main><header><strong>${escapeHtml(school)}</strong><p>${escapeHtml(campus)}</p></header>
  <h1>${title}</h1><p><small>${serial} · Issued ${escapeHtml(record.issued_on)}</small></p><p>${description}</p>
  <dl><dt>Student</dt><dd>${escapeHtml(name)}</dd><dt>Admission number</dt><dd>${escapeHtml(admissionNo)}</dd>
  <dt>Grade</dt><dd>${escapeHtml(grade)}</dd><dt>Academic year</dt><dd>${escapeHtml(schoolYear)}</dd>${leaving}</dl>
  <footer>Approved by ${escapeHtml(record.approver)}, ${escapeHtml(record.approver_role ?? 'Principal')}</footer></main></body></html>`);
}

function printStudentIdCard(record:StudentIdCardDocument) {
  const {school,campus,name,grade,admissionNo,schoolYear} = record.document;
  const serial = certificateSerial('id_card',record.serial);
  return privatePrintDocument(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  <title>Student ID card · ${serial}</title><style>
  body{box-sizing:border-box;margin:0 auto;padding:18px;max-width:540px;font:14px/1.4 system-ui,sans-serif;color:#18181b}
  main{box-sizing:border-box;width:86mm;min-height:54mm;max-width:100%;padding:4mm;border:1px solid #54505e;
   border-top:3px solid #5638b5;border-radius:3mm;display:grid;align-content:space-between;gap:3mm;overflow-wrap:anywhere}
  header,footer{display:flex;flex-wrap:wrap;justify-content:space-between;gap:3px 8px}
  header p,footer,p{margin:0} header p,dt,footer{color:#45414e} header p,footer{font-size:9pt}
  h1{font-size:10pt;font-weight:600;margin:0} h2{font-size:14pt;line-height:1.15;margin:0 0 5px}
  dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 8px;margin:0}
  dt{font-size:8pt} dd{font-size:9pt;font-weight:600;margin:0}
  footer{border-top:1px solid #77727f;padding-top:2mm}
  .print-help{margin-bottom:16px}
  @page{margin:12mm}
  @media print{body{padding:0;margin:0;max-width:none} .print-help{display:none} main{break-inside:avoid}}
  </style></head><body><p class="print-help">Use your browser’s Print command to print or save a PDF. Select Actual size to print the card.</p>
  <main><header><div><strong>${escapeHtml(school)}</strong><p>${escapeHtml(campus)}</p></div><h1>Student ID card</h1></header>
  <div><h2>${escapeHtml(name)}</h2><dl><div><dt>Admission number</dt><dd>${escapeHtml(admissionNo)}</dd></div>
  <div><dt>Grade</dt><dd>${escapeHtml(grade)}</dd></div>
  <div><dt>Academic year</dt><dd>${escapeHtml(schoolYear)}</dd></div></dl></div>
  <footer><strong>${serial}</strong><span>Issued ${escapeHtml(record.issued_on)}</span></footer></main></body></html>`);
}
