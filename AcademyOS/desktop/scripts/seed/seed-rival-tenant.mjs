// Seeds a second tenant, "QA Rival School", for cross-tenant isolation tests (DEV Supabase project only).
// It also makes sure QA Test School has one medical visit and one counselling session so the isolation
// check has a record of every tested module to aim at. Both steps are idempotent: re-running rebuilds the
// rival school from scratch and leaves existing QA records alone.
// Usage: set -a; . ./.env.staged; set +a; node scripts/seed/seed-rival-tenant.mjs
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {readFileSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {targetIds, tenants} from './tenant-targets.mjs';

const envFile = new URL('../../.env.local', import.meta.url);
if (existsSync(envFile)) for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim();
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
if (url.includes('gbmnaunmwczatheeqjil')) throw new Error('Refusing to seed the production project.');

const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const domain = 'rival.academyos.test';
const slug = 'qa-rival-school';
const mail = local => `${local}@${domain}`;
const must = ({data, error}, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

// [member id, name, roster role, dashboard]
const staff = [
  ['rv-director', 'Harish Chandra', 'Director', '/director'],
  ['rv-teacher', 'Leela Thomas', 'Teacher', '/teacher'],
  ['rv-finance', 'Mohan Bhat', 'Finance', '/staff'],
  ['rv-admissions', 'Rekha Sen', 'Admissions', '/staff'],
  ['rv-library', 'Imran Qureshi', 'Library', '/staff'],
  ['rv-medical', 'Dr. Swati Desai', 'Medical Room', '/staff'],
  ['rv-counsellor', 'Nandini Rao', 'Counsellor', '/staff'],
];
const students = [
  ['rv-s1', 'Tara Fernandes', 'RV-001', 'Grade 6'], ['rv-s2', 'Ishaan Kohli', 'RV-002', 'Grade 6'],
  ['rv-s3', 'Zoya Mirza', 'RV-003', 'Grade 6'], ['rv-s4', 'Dev Malhotra', 'RV-004', 'Grade 7'],
];

async function ensureUser(email, name) {
  const {data, error} = await db.auth.admin.createUser({email, password, email_confirm: true, user_metadata: {name}});
  if (!error) return data.user;
  if (!/already|registered|exists/i.test(error.message)) throw error;
  for (let page = 1; page < 50; page++) {
    const list = await db.auth.admin.listUsers({page, perPage: 200});
    if (list.error) throw list.error;
    const found = list.data.users.find(u => u.email === email);
    if (found) {
      const updated = await db.auth.admin.updateUserById(found.id, {password, email_confirm: true});
      if (updated.error) throw updated.error;
      return updated.data.user;
    }
    if (list.data.users.length < 200) break;
  }
  throw new Error('Could not create or find ' + email);
}
async function findUser(email) {
  for (let page = 1; page < 50; page++) {
    const list = must(await db.auth.admin.listUsers({page, perPage: 200}), 'list users');
    const found = list.users.find(u => u.email === email);
    if (found) return found;
    if (list.users.length < 200) return null;
  }
  return null;
}
const revisionOf = async id => must(await db.from('academyos_workspaces').select('revision').eq('id', id).single(), 'read revision').revision;
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- rival school
const owner = await ensureUser(mail('owner'), 'Gautam Rival');
const users = {};
for (const [id, name] of staff) users[id] = await ensureUser(mail(id.replace('rv-', '')), name);
const guardian = await ensureUser(mail('parent'), 'Maria Fernandes');

must(await db.from('academyos_workspaces').delete().eq('slug', slug), 'remove old rival school');

const campus = {id: 'rv-main', name: 'Rival campus', city: 'Pune', code: 'RVL', address: '44 FC Road, Shivajinagar, Pune, Maharashtra 411004',
  inChargeId: 'rv-director', staffIds: staff.map(([id]) => id), studentIds: students.map(([id]) => id)};
const configuration = {
  version: 1,
  school: {name: 'QA Rival School', legalName: 'QA Rival School Society', slug, email: mail('owner'), phone: '+91 98220 54321', board: 'ICSE',
    timezone: 'Asia/Kolkata', language: 'English', address: '44 FC Road, Shivajinagar, Pune, Maharashtra 411004'},
  campuses: [campus],
  academic: {name: '2026–27', start: '2026-06-01', end: '2027-03-31', grades: ['Grade 6', 'Grade 7'],
    subjects: ['English', 'Mathematics', 'Science'], week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], holidays: []},
  members: [{id: 'rv-owner', name: 'Gautam Rival', email: mail('owner'), role: 'School Admin', status: 'Active'}],
  students: students.map(([id, name, admissionNo, grade]) => ({id, name, admissionNo, grade})),
  classes: [
    {id: 'rv-6a', grade: 'Grade 6', section: 'A', campusId: 'rv-main', classTeacherId: 'rv-teacher',
      subjectTeachers: [{memberId: 'rv-teacher', subject: 'Mathematics'}], studentIds: ['rv-s1', 'rv-s2', 'rv-s3']},
    {id: 'rv-7a', grade: 'Grade 7', section: 'A', campusId: 'rv-main', classTeacherId: 'rv-teacher',
      subjectTeachers: [{memberId: 'rv-teacher', subject: 'Science'}], studentIds: ['rv-s4']},
  ],
  departments: [],
  brand: {color: '#c2410c', initials: 'RV', dateFormat: 'DD MMM YYYY', numberFormat: 'Indian (1,00,000)', receiptPrefix: 'RVR', reportPrefix: 'RVP',
    parentPortal: true, studentPortal: false, studentPortalMinGrade: 6},
  completed: ['school', 'academics', 'people'], checks: [], domain: '', domainVerified: false, activated: true, pause: false,
  deletionScheduled: false, retentionHold: false, staffTasks: [], roleAssignments: [],
  activity: [{id: 'rv-a1', text: 'QA Rival School seeded for tenant-isolation testing.'}],
};
const workspace = must(await db.from('academyos_workspaces').insert({owner_id: owner.id, slug, school_name: 'QA Rival School', configuration}).select('id').single(), 'create rival workspace');

for (const [id, name, role] of staff) {
  const invite = must(await db.rpc('academyos_prepare_invitation', {p_owner: owner.id, p_workspace: workspace.id, p_revision: await revisionOf(workspace.id),
    p_member: {id, name, email: mail(id.replace('rv-', '')), role}, p_departments: []}), `invite ${role}`);
  must(await db.rpc('academyos_accept_invitation', {p_invitation: invite.id, p_user: users[id].id}), `accept ${role}`);
}
must(await db.from('academyos_family_links').insert({id: randomUUID(), workspace_id: workspace.id, student_id: 'rv-s1', role: 'guardian',
  email: mail('parent'), user_id: guardian.id, approved_by: owner.id, accepted_at: new Date().toISOString(), consent_version: 'family-portal-v1'}), 'family link');

// Counselling sessions need the student on the counsellor's caseload, which a teacher's first referral creates.
const referral = (workspaceId, revision, teacher, classId, studentId, counsellorMember, id) => db.rpc('academyos_submit_counselling_referral', {
  p_workspace: workspaceId, p_revision: revision, p_actor: teacher.user, p_member: teacher.member, p_id: id, p_class: classId,
  p_student: studentId, p_recipient: counsellorMember, p_reason: 'Seems withdrawn in class this week; please check in.'});

// One record per tested module, written through the same RPCs the API routes call. Ids and values are fixed,
// so a re-run is an idempotent retry (the RPCs accept an identical repeat) and never adds duplicates.
async function moduleRecords(workspaceId, tenant, who) {
  const revision = await revisionOf(workspaceId);
  const ids = targetIds(tenant), label = tenant.name, [, student] = tenant.students;
  const present = [];
  const run = async (name, call) => {
    const {error} = await call();
    if (error) console.warn(`  ! ${label} ${name}: ${error.message}`); else present.push(name);
  };
  await run('fee charge', () => db.rpc('academyos_write_fee', {p_workspace: workspaceId, p_revision: revision, p_actor: who.finance, p_id: ids.feeCharge,
    p_action: 'charge', p_details: {title: `${label} isolation fee`, studentId: student, amount: 1250000, dueOn: '2027-01-15'}}));
  await run('admission', () => db.rpc('academyos_update_admission', {p_workspace: workspaceId, p_setup_revision: revision, p_id: ids.admission, p_revision: 0,
    p_actor: who.admissions, p_action: 'create', p_values: {studentName: `${label} Applicant`, guardianName: `${label} Guardian`,
      email: `applicant@${tenant.domain}`, grade: 'Grade 6', source: 'Walk-in', followUpOn: '2027-01-10'}}));
  await run('library book', () => db.rpc('academyos_update_library', {p_workspace: workspaceId, p_setup_revision: revision, p_actor: who.library,
    p_action: 'add_book', p_id: ids.book, p_today: day(0), p_values: {title: `${label} Field Guide`, author: 'Isolation Tester', isbn: ''}}));
  await run('library copy', () => db.rpc('academyos_update_library', {p_workspace: workspaceId, p_setup_revision: revision, p_actor: who.library,
    p_action: 'add_copy', p_id: ids.copy, p_today: day(0), p_values: {bookId: ids.book, code: `${tenant.prefix.toUpperCase()}-ISO-1`}}));
  await run('medical visit', () => db.rpc('academyos_medical_record', {p_workspace: workspaceId, p_revision: revision, p_actor: who.medical,
    p_member: `${tenant.prefix}-medical`, p_id: ids.medicalVisit, p_campus: tenant.campus, p_student: student, p_reason: `${label} isolation visit`,
    p_care: 'Observed and returned to class.', p_sent_home: false, p_callback: 'not_needed'}));
  await run('counselling referral', () => referral(workspaceId, revision, {user: who.teacher, member: `${tenant.prefix}-teacher`}, tenant.classId, student,
    `${tenant.prefix}-counsellor`, ids.referral));
  await run('counselling session', () => db.rpc('academyos_change_counselling_record', {p_workspace: workspaceId, p_revision: revision, p_actor: who.counsellor,
    p_member: `${tenant.prefix}-counsellor`, p_id: ids.session, p_action: 'schedule', p_values: {studentId: student, sessionOn: '2027-01-20', startsAt: '10:30'}}));
  return present;
}
const rivalRecords = await moduleRecords(workspace.id, tenants.rival, {finance: users['rv-finance'].id, admissions: users['rv-admissions'].id,
  library: users['rv-library'].id, medical: users['rv-medical'].id, counsellor: users['rv-counsellor'].id, teacher: users['rv-teacher'].id});

// ---------------------------------------------------------------- QA targets (additive only)
const qa = must(await db.from('academyos_workspaces').select('id').eq('slug', tenants.qa.slug).maybeSingle(), 'find QA school');
let qaRecords = [];
if (qa) {
  const who = {};
  for (const local of ['finance', 'admissions', 'library', 'medical', 'counsellor', 'teacher']) who[local] = (await findUser(`${local}@${tenants.qa.domain}`))?.id;
  if (Object.values(who).every(Boolean)) qaRecords = await moduleRecords(qa.id, tenants.qa, who);
  else console.warn('  ! QA Test School accounts are missing; run seed-test-users.mjs first.');
}

const rows = [['School owner', mail('owner'), '/workspace'],
  ...staff.map(([id, name, role, dashboard]) => [`${role} — ${name}`, mail(id.replace('rv-', '')), dashboard]),
  ['Parent / guardian of Tara Fernandes', mail('parent'), '/family']];
mkdirSync(new URL('../../test-results/', import.meta.url), {recursive: true});
const table = ['| Role | Email | Lands on |', '|---|---|---|', ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
writeFileSync(new URL('../../test-results/RIVAL-ACCOUNTS.md', import.meta.url),
  `# AcademyOS rival-tenant QA accounts (dev project only)\n\nPassword for every account: \`${password}\`\nSchool: QA Rival School (\`${slug}\`)\n\n${table}\n`);
console.log(table);
console.log(`\nRival workspace ${workspace.id}; records: ${rivalRecords.join(', ') || 'none'}`);
console.log(`QA Test School targets present: ${qaRecords.join(', ') || 'none'}`);
