import 'server-only';
import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/lib/academic-timetable';
import {
  certificateActions,certificateKinds,certificateRoles,certificateSerial,
  type CertificateAction,type CertificateKind,type CertificateQueue,type CertificateRecord,type CertificateStaffView,
} from '@/lib/certificates';
import {familyEmail} from '@/lib/family-portals';
import {schoolDate,validTaskDate} from '@/lib/staff-tasks';
import type {WorkspaceRoleConfiguration} from '@/lib/workspace-roles';
import {workspaceIdPattern} from '@/lib/workspace-roles';
import {academicReply} from './academic-timetable';
import {adminSupabase} from './admin';
import {familyStorageMissing,readFamilyLinks} from './family-access';
import {serverSupabase} from './server';
import {staffMembership} from './staff';

type CertificateScope = {
  view:CertificateStaffView|'guardian'; role:typeof certificateRoles[CertificateStaffView]|'guardian';
  workspace:string; state:WorkspaceRoleConfiguration; revision:number; userId:string;
  member?:string; campusIds?:string[]; guardian?:{link:string;student:string;email:string};
};
type CertificateRow = {
  id:string; campus_id:string; student_label:string; admission_number:string; kind:CertificateKind; note:string;
  status:'requested'|'approved'|'declined'|'issued'|'cancelled'; revision:number; requested_at:string;
  finance_at:string|null; library_at:string|null; approver:string|null; decision_note:string|null;
  issued_on:string|null; serial:number|null;
};
type IssuedCertificate = {kind:CertificateKind; serial:number; issued_on:string; departure_on:string|null; approver:string;
  document:{school:string;campus:string;name:string;grade:string;admissionNo:string;schoolYear:string}};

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
  const campusIds = view==='principal' ? access.state.campuses
    .filter(campus=>campus.inChargeId===access.member.id || campus.staffIds?.includes(access.member.id)).map(campus=>campus.id) : undefined;
  return {scope:{view,role,workspace:workspaceOrLink,state:access.state,revision:access.workspace.revision,
    userId:user.id,member:access.member.id,campusIds}};
}

export function certificateError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'An open request for this certificate already exists. Reload the register.'},409);
  if (code==='42501') return academicReply({error:'This request is outside your campus access.'},403);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (familyStorageMissing(error)) return academicReply({error:'Certificates are waiting for the school database update.'},503);
  return academicReply({error:'Certificates could not be reached. Try again shortly.'},503);
}

const pageSize = 20;
const table = ()=>adminSupabase().from('academyos_certificates');
const fieldList = 'id,campus_id,student_label,admission_number,kind,status,revision,requested_at,finance_at,library_at,issued_on,serial';

export async function readCertificateQueue(request:NextRequest,scope:CertificateScope) {
  const params = request.nextUrl.searchParams;
  const id = params.get('print');
  const page = Number(params.get('page') ?? '0');
  if (id!==null) {
    if (!workspaceIdPattern.test(id) || !['office','principal','guardian'].includes(scope.view) || scope.campusIds?.length===0)
      return academicReply({error:'This certificate is unavailable.'},404);
    let query = table().select('kind,serial,issued_on,departure_on,approver,document')
      .eq('workspace_id',scope.workspace).eq('id',id).eq('status','issued');
    if (scope.guardian) query = query.eq('student_id',scope.guardian.student);
    if (scope.campusIds) query = query.in('campus_id',scope.campusIds);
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
  let query = table().select(fieldList+(scope.view==='office'||scope.view==='principal'?',note,approver,decision_note':scope.guardian?',decision_note':''))
    .eq('workspace_id',scope.workspace);
  if (scope.guardian) query = query.eq('student_id',scope.guardian.student);
  if (scope.campusIds) query = query.in('campus_id',scope.campusIds);
  if (scope.view==='finance') query = query.eq('status','requested').is('finance_at',null);
  if (scope.view==='library') query = query.eq('status','requested').is('library_at',null);
  const {data,error} = await query.order('requested_at',{ascending:false}).order('id',{ascending:false})
    .range(page*pageSize,page*pageSize+pageSize);
  if (error) throw error;
  const zone = academicTimezone(scope.state);
  const records = (data ?? []) as unknown as CertificateRow[];
  result.hasMore = records.length>pageSize;
  result.records = records.slice(0,pageSize).map((row):CertificateRecord=>({
    id:row.id,kind:row.kind,revision:row.revision,
    stage:row.status==='requested' ? row.finance_at&&row.library_at?'approval':'clearance' : row.status,
    ...(scope.guardian ? {} : {student:row.student_label,admissionNo:row.admission_number,
      campus:scope.state.campuses.find(campus=>campus.id===row.campus_id)?.name}),
    requestedOn:schoolDate(zone,new Date(row.requested_at)),issuedOn:row.issued_on,
    serial:row.serial===null ? null : certificateSerial(row.kind,row.serial),
    finance:!!row.finance_at,library:!!row.library_at,note:row.note,
    approver:row.approver,decisionNote:row.decision_note,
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

function escapeHtml(text:string|null) {
  return (text ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;');
}

function printCertificate(record:IssuedCertificate) {
  const {school,campus,name,grade,admissionNo,schoolYear} = record.document;
  const title = certificateKinds[record.kind];
  const serial = certificateSerial(record.kind,record.serial);
  const leaving = record.departure_on ? '<dt>Leaving date</dt><dd>'+escapeHtml(record.departure_on)+'</dd>' : '';
  const description = record.kind==='transfer' ? 'This certifies that the student shown below attended this school and left on the date recorded.'
    : 'This certifies that the student shown below is enrolled at this school for the academic year stated.';
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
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
  <footer>Approved by ${escapeHtml(record.approver)}, Principal</footer></main></body></html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
  }});
}
