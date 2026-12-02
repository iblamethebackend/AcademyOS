// Seeds a "QA Test School" with one confirmed account per dashboard in a DEV Supabase project.
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local (or the environment).
// Usage: node scripts/seed/seed-test-users.mjs        Re-running rebuilds the QA school from scratch.
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {readFileSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';

const envFile = new URL('../../.env.local', import.meta.url);
if (existsSync(envFile)) for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim();
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
if (url.includes('gbmnaunmwczatheeqjil') && process.env.I_KNOW_THIS_IS_PRODUCTION !== 'yes') throw new Error('Refusing to seed the production project.');

const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const domain = 'qa.academyos.test';
const slug = 'qa-test-school';
const mail = local => `${local}@${domain}`;

// [member id, name, roster role, dashboard, optional extra roles]
const staff = [
  ['qa-director', 'Meera Iyer', 'Director', '/director'],
  ['qa-principal', 'Rahul Menon', 'Principal', '/staff'],
  ['qa-teacher', 'Priya Sharma', 'Teacher', '/teacher'],
  ['qa-teacher-2', 'Vikram Nair', 'Teacher', '/teacher'],
  ['qa-front-office', 'Kavya Reddy', 'Front office', '/staff'],
  ['qa-admissions', 'Sneha Kulkarni', 'Admissions', '/staff'],
  ['qa-finance', 'Arjun Rao', 'Finance', '/staff'],
  ['qa-hr', 'Divya Pillai', 'HR', '/staff'],
  ['qa-exams', 'Anil Joshi', 'Examinations', '/staff'],
  ['qa-library', 'Fatima Sheikh', 'Library', '/staff'],
  ['qa-labs', 'Rohan Das', 'Science Labs', '/staff'],
  ['qa-arts', 'Ishita Bose', 'Performing Arts', '/staff'],
  ['qa-sports', 'Karan Singh', 'Sports & Physical Education', '/staff'],
  ['qa-facilities', 'Suresh Kumar', 'Facilities & Stores', '/staff'],
  ['qa-transport', 'Manoj Yadav', 'Transport', '/staff'],
  ['qa-medical', 'Dr. Anjali Gupta', 'Medical Room', '/staff'],
  ['qa-counsellor', 'Neha Kapoor', 'Counsellor', '/staff'],
  ['qa-safeguarding', 'Sanjay Verma', 'Department staff', '/staff', ['Safeguarding Lead']],
  ['qa-it', 'Aditya Patil', 'School IT', '/staff'],
  ['qa-hostel', 'Lakshmi Narayan', 'Hostel & meals', '/staff'],
  ['qa-canteen', 'Ravi Shetty', 'Canteen', '/staff'],
  ['qa-store', 'Pooja Mehta', 'Uniform & Book Store', '/staff'],
  ['qa-alumni', 'Farhan Ali', 'Alumni & Outreach', '/staff'],
  ['qa-communications', 'Tanya Malhotra', 'Communications', '/staff'],
  ['qa-department', 'Gopal Krishnan', 'Department staff', '/staff'],
];
const students = [
  ['qa-s1', 'Aarav Mehta', 'QA-001', 'Grade 6'], ['qa-s2', 'Anika Patel', 'QA-002', 'Grade 6'], ['qa-s3', 'Kabir Shah', 'QA-003', 'Grade 6'],
  ['qa-s4', 'Diya Nair', 'QA-004', 'Grade 6'], ['qa-s5', 'Vihaan Rao', 'QA-005', 'Grade 7'], ['qa-s6', 'Myra Singh', 'QA-006', 'Grade 7'],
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
const must = ({data, error}, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

const owner = await ensureUser(mail('owner'), 'Nisha Jain');
const users = {};
for (const [id, name] of staff) users[id] = await ensureUser(mail(id.replace('qa-', '')), name);
const guardian = await ensureUser(mail('parent'), 'Sunita Mehta');
const studentUser = await ensureUser(mail('student'), 'Aarav Mehta');

// Rebuild the QA school (cascades invitations, family links and module records).
must(await db.from('academyos_workspaces').delete().eq('slug', slug), 'remove old QA school');

const campus = {id: 'qa-main', name: 'Main campus', city: 'Bengaluru', code: 'MAIN', address: '12 Residency Road, Bengaluru, Karnataka 560025',
  inChargeId: 'qa-principal', staffIds: staff.map(([id]) => id), studentIds: students.map(([id]) => id)};
const configuration = {
  version: 1,
  school: {name: 'QA Test School', legalName: 'QA Test School Trust', slug, email: mail('owner'), phone: '+91 98450 12345', board: 'CBSE',
    timezone: 'Asia/Kolkata', language: 'English', address: '12 Residency Road, Bengaluru, Karnataka 560025'},
  campuses: [campus],
  academic: {name: '2026–27', start: '2026-06-01', end: '2027-03-31', grades: ['Grade 5', 'Grade 6', 'Grade 7', 'Grade 8'],
    subjects: ['English', 'Mathematics', 'Science', 'Social Studies', 'Hindi'], week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    holidays: [{id: 'qa-h1', name: 'Winter break', date: '2026-12-24'}]},
  members: [{id: 'qa-owner', name: 'Nisha Jain', email: mail('owner'), role: 'School Admin', status: 'Active'}],
  students: students.map(([id, name, admissionNo, grade]) => ({id, name, admissionNo, grade})),
  classes: [
    {id: 'qa-6a', grade: 'Grade 6', section: 'A', campusId: 'qa-main', classTeacherId: 'qa-teacher',
      subjectTeachers: [{memberId: 'qa-teacher', subject: 'Mathematics'}, {memberId: 'qa-teacher-2', subject: 'Science'}], studentIds: ['qa-s1', 'qa-s2', 'qa-s3', 'qa-s4']},
    {id: 'qa-7a', grade: 'Grade 7', section: 'A', campusId: 'qa-main', classTeacherId: 'qa-teacher-2',
      subjectTeachers: [{memberId: 'qa-teacher-2', subject: 'Science'}, {memberId: 'qa-teacher', subject: 'Mathematics'}], studentIds: ['qa-s5', 'qa-s6']},
  ],
  departments: [],
  brand: {color: '#5856d6', initials: 'QA', dateFormat: 'DD MMM YYYY', numberFormat: 'Indian (1,00,000)', receiptPrefix: 'RCPT', reportPrefix: 'RPT',
    parentPortal: true, studentPortal: true, studentPortalMinGrade: 6},
  completed: ['school', 'academics', 'people'], checks: [], domain: '', domainVerified: false, activated: true, pause: false,
  deletionScheduled: false, retentionHold: false, staffTasks: [], roleAssignments: [],
  activity: [{id: 'qa-a1', text: 'QA Test School seeded for end-to-end testing.'}],
};
const workspace = must(await db.from('academyos_workspaces').insert({owner_id: owner.id, slug, school_name: 'QA Test School', configuration}).select().single(), 'create workspace');

// Invite and accept each staff member through the same RPCs the app uses.
for (const [id, name, role] of staff) {
  const {revision} = must(await db.from('academyos_workspaces').select('revision').eq('id', workspace.id).single(), 'read revision');
  const invite = must(await db.rpc('academyos_prepare_invitation', {p_owner: owner.id, p_workspace: workspace.id, p_revision: revision,
    p_member: {id, name, email: mail(id.replace('qa-', '')), role}, p_departments: []}), `invite ${role}`);
  must(await db.rpc('academyos_accept_invitation', {p_invitation: invite.id, p_user: users[id].id}), `accept ${role}`);
}

// Extra roles (e.g. Safeguarding Lead) are role assignments on an accepted member.
const extra = staff.filter(entry => entry[4]).map(([id, , , , roles]) => ({memberId: id, userId: users[id].id, roles, updatedAt: new Date().toISOString()}));
if (extra.length) {
  const current = must(await db.from('academyos_workspaces').select('configuration,revision').eq('id', workspace.id).single(), 'read config');
  must(await db.from('academyos_workspaces').update({configuration: {...current.configuration, roleAssignments: extra}, revision: current.revision + 1})
    .eq('id', workspace.id).eq('revision', current.revision), 'role assignments');
}

// Accepted family-portal links for the guardian and the student.
const now = new Date().toISOString();
must(await db.from('academyos_family_links').insert([
  {id: randomUUID(), workspace_id: workspace.id, student_id: 'qa-s1', role: 'guardian', email: mail('parent'), user_id: guardian.id,
    approved_by: owner.id, accepted_at: now, consent_version: 'family-portal-v1'},
  {id: randomUUID(), workspace_id: workspace.id, student_id: 'qa-s1', role: 'student', email: mail('student'), user_id: studentUser.id,
    approved_by: owner.id, accepted_at: now, consent_version: 'family-portal-v1'},
]), 'family links');

const rows = [['School owner', mail('owner'), '/workspace'],
  ...staff.map(([id, name, role, dashboard, roles]) => [`${roles ? roles.join(', ') : role} — ${name}`, mail(id.replace('qa-', '')), dashboard]),
  ['Parent / guardian of Aarav Mehta', mail('parent'), '/family'], ['Student (Aarav Mehta, Grade 6)', mail('student'), '/family']];
mkdirSync(new URL('../../test-results/', import.meta.url), {recursive: true});
const table = ['| Role | Email | Lands on |', '|---|---|---|', ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
writeFileSync(new URL('../../test-results/TEST-ACCOUNTS.md', import.meta.url),
  `# AcademyOS QA accounts (dev project only)\n\nPassword for every account: \`${password}\`\nSchool: QA Test School (\`${slug}\`)\n\n${table}\n`);
console.log(table + `\n\nPassword: ${password}\nWritten to test-results/TEST-ACCOUNTS.md`);
