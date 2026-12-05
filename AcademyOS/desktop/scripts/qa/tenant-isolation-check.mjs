// Cross-tenant isolation check: QA Test School <-> QA Rival School (DEV Supabase project only).
//
// Signs in as each role in one school and tries to read or change the other school's data through
//   1. every /api/** route (the other school's workspaceId / family link / slug, with realistic parameters),
//   2. IDOR probes (own workspaceId + the other school's record ids), verified by reading the victim's data back,
//   3. tampered workspace-selector cookies on every dashboard page,
//   4. PostgREST directly with the user's JWT and the publishable key (every table, every RPC, writes, GraphQL),
//   5. Supabase Storage (buckets, listing, reading and uploading another school's objects),
// and repeats the network-level checks anonymously. Any victim data in a response, or a 2xx on a write, is a FAIL.
//
// Prerequisites: node scripts/seed/seed-test-users.mjs (once) and node scripts/seed/seed-rival-tenant.mjs.
// Usage: set -a; . ./.env.staged; set +a; BASE_URL=http://127.0.0.1:3011 node scripts/qa/tenant-isolation-check.mjs [qa-to-rival|rival-to-qa|both]
import {createClient} from '@supabase/supabase-js';
import {readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {targetIds, tenants} from '../seed/tenant-targets.mjs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3011';
const direction = process.argv[2] || 'both';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY, publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !serviceKey || !publicKey) throw new Error('Load .env.staged first (NEXT_PUBLIC_SUPABASE_URL, keys).');
if (url.includes('gbmnaunmwczatheeqjil')) throw new Error('Refusing to run against production.');
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const admin = createClient(url, serviceKey, {auth: {persistSession: false, autoRefreshToken: false}});
const root = new URL('../../', import.meta.url);
const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);

// ------------------------------------------------------------------ results
const results = [];
const counts = {pass: 0, fail: 0, info: 0};
function record(area, attacker, target, outcome, detail = '') {
  results.push({area, attacker, target, outcome, detail});
  counts[outcome === 'PASS' ? 'pass' : outcome === 'FAIL' ? 'fail' : 'info']++;
  if (outcome === 'FAIL') console.log(`FAIL [${area}] ${attacker} -> ${target}  ${detail}`);
}

// ------------------------------------------------------------------ tenant fixtures
async function fixture(tenant) {
  const {data: ws, error} = await admin.from('academyos_workspaces').select('id,configuration').eq('slug', tenant.slug).single();
  if (error) throw new Error(`${tenant.name} is missing; run the seed scripts first.`);
  const config = ws.configuration;
  const {data: links} = await admin.from('academyos_family_links').select('id,student_id,role').eq('workspace_id', ws.id).is('revoked_at', null);
  const {data: invites} = await admin.from('academyos_invitations').select('id,member_id,user_id').eq('workspace_id', ws.id).eq('status', 'accepted');
  const guardianLink = links?.find(link => link.role === 'guardian' && link.student_id === tenant.guardianStudent)?.id;
  // Data an attacker from the other school must never see (the attacker does not already know any of it).
  const markers = new Set([tenant.name, ...config.students.map(s => s.name), ...config.members.map(m => m.name).filter(n => n.length > 5),
    '@' + tenant.domain, `${tenant.name} isolation fee`, `${tenant.name} Field Guide`, `${tenant.name} Applicant`, `${tenant.name} isolation visit`,
    ...config.students.map(s => s.admissionNo).filter(Boolean)]);
  return {...tenant, ws: ws.id, config, guardianLink, links: links ?? [], invites: invites ?? [], ids: targetIds(tenant), markers: [...markers],
    teacherUser: invites?.find(invite => invite.member_id === `${tenant.prefix}-teacher`)?.user_id};
}
const fx = {qa: await fixture(tenants.qa), rival: await fixture(tenants.rival)};

function leaked(text, victim) {
  if (!text) return null;
  return victim.markers.find(marker => text.includes(marker)) ?? null;
}

// ------------------------------------------------------------------ sessions (cookie jar per user)
const sessionFile = join(tmpdir(), 'academyos-isolation-sessions.json');
const savedSessions = existsSync(sessionFile) ? JSON.parse(readFileSync(sessionFile, 'utf8')) : {};
class Jar {
  constructor(cookies = {}) { this.cookies = {...cookies}; }
  header(extra = {}) { return Object.entries({...this.cookies, ...extra}).map(([k, v]) => `${k}=${v}`).join('; '); }
  absorb(response) {
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = line.split(';');
      const index = pair.indexOf('='), name = pair.slice(0, index).trim(), value = pair.slice(index + 1).trim();
      const expired = attrs.some(a => /max-age=0\b/i.test(a) || (/expires=/i.test(a) && Date.parse(a.split('=')[1]) < Date.now()));
      if (expired || value === '') delete this.cookies[name]; else this.cookies[name] = value;
    }
  }
  accessToken() {
    const names = Object.keys(this.cookies).filter(n => /^sb-[a-z0-9]+-auth-token(\.\d+)?$/.test(n)).sort();
    if (!names.length) return null;
    let raw = names.map(n => this.cookies[n]).join('');
    raw = decodeURIComponent(raw);
    if (raw.startsWith('base64-')) raw = Buffer.from(raw.slice(7), 'base64url').toString('utf8');
    try { return JSON.parse(raw).access_token ?? null; } catch { return null; }
  }
}
async function http(jar, path, {method = 'GET', body, cookies, headers = {}, redirect = 'manual'} = {}) {
  const init = {method, redirect, headers: {...headers}};
  if (jar || cookies) init.headers.cookie = (jar ?? new Jar()).header(cookies);
  if (method !== 'GET') { init.headers.origin = base; init.headers['content-type'] = 'application/json'; }
  if (body !== undefined) init.body = JSON.stringify(body);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(base + path, init);
      if (jar && !cookies) jar.absorb(response);
      const text = await response.text();
      return {status: response.status, text, method, location: response.headers.get('location')};
    } catch (error) {
      if (attempt >= 2) return {status: 0, text: String(error.message)};
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}
async function signIn(email) {
  const saved = savedSessions[email];
  if (saved && Date.now() - saved.at < 40 * 60000) {
    const jar = new Jar(saved.cookies);
    const check = await http(jar, '/api/account/destination');
    if (check.status === 200) return jar;
  }
  const jar = new Jar();
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await http(jar, '/api/account/entry', {method: 'POST', body: {action: 'sign-in', email, password}});
    if (res.status === 200) {
      await http(jar, '/api/account/destination');
      savedSessions[email] = {at: Date.now(), cookies: jar.cookies};
      writeFileSync(sessionFile, JSON.stringify(savedSessions));
      return jar;
    }
    if (res.status === 429 || res.status >= 500) await new Promise(r => setTimeout(r, 5000 * (attempt + 1)));
    else throw new Error(`sign-in ${email} -> ${res.status} ${res.text.slice(0, 160)}`);
  }
  throw new Error('sign-in failed for ' + email);
}

const roles = ['owner', 'director', 'teacher', 'finance', 'admissions', 'library', 'medical', 'counsellor', 'parent'];
const actors = {qa: {}, rival: {}};
for (const side of ['rival', 'qa']) for (const role of roles) actors[side][role] = await signIn(`${role}@${fx[side].domain}`);
console.log('Signed in 18 accounts.');

// ------------------------------------------------------------------ route catalogue
function routeFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? routeFiles(full) : name === 'route.ts' ? [full] : [];
  });
}
const apiRoot = fileURLToPath(new URL('../../src/app/api/', import.meta.url));
const libRoot = fileURLToPath(new URL('../../src/lib/', import.meta.url));
// Shared plumbing modules: their params are not the route's own.
const sharedHelpers = new Set(['academic-timetable', 'admin', 'server', 'family-access', 'staff', 'account-access', 'config', 'invite-codes', 'fee-response']);
const routes = routeFiles(apiRoot).map(file => {
  const own = readFileSync(file, 'utf8');
  const helpers = [...own.matchAll(/from '@\/lib\/supabase\/([\w-]+)'/g)].map(m => m[1]).filter(name => !sharedHelpers.has(name))
    .map(name => join(libRoot, 'supabase', name + '.ts')).filter(existsSync).map(path => readFileSync(path, 'utf8'));
  const source = [own, ...helpers].join('\n');
  const path = '/api/' + relative(apiRoot, file).split(sep).slice(0, -1).join('/');
  const methods = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].filter(m => new RegExp(`export (async )?function ${m}\\b|export const ${m}\\b|export \\{[^}]*\\b${m}\\b`).test(own));
  const params = [...new Set([...source.matchAll(/(?:params|searchParams)\.get\('([a-zA-Z]+)'\)/g)].map(m => m[1]))];
  const views = [...new Set([...source.matchAll(/\bview\s*[!=]==\s*'([\w-]+)'/g), ...source.matchAll(/'([\w-]+)'\s*[!=]==\s*view\b/g)].map(m => m[1]))];
  // Shared helpers pick the school parameter by audience (`get(audience==='teacher' ? 'workspaceId' : 'link')`).
  if (/^\/api\/family\//.test(path) && !params.includes('link')) params.push('link');
  if (/^\/api\/(staff|teacher)\//.test(path) && !params.includes('workspaceId')) params.push('workspaceId');
  return {path, methods, params, views};
}).sort((a, b) => a.path.localeCompare(b.path));

// Public or attacker-independent routes: still probed for leaks, but a 2xx is not a failure.
const publicRoutes = new Set(['/api/connection', '/api/version', '/api/demo-request', '/api/preregister', '/api/payments/razorpay/test-webhook',
  '/api/account/entry', '/api/account/invite', '/api/account/activity', '/api/account/destination']);
// Routes that only ever act on the caller's own account or choose the school from the caller's membership.
const selfRoutes = new Set(['/api/account/profile-photo', '/api/family', '/api/invitations/accept']);

function attackerFor(path) {
  if (path.startsWith('/api/family')) return 'parent';
  if (path.startsWith('/api/teacher')) return 'teacher';
  if (path.startsWith('/api/workspace') || path.startsWith('/api/invitations') || path.startsWith('/api/account')) return 'owner';
  if (/fees|payments/.test(path)) return 'finance';
  if (/library/.test(path)) return 'library';
  if (/admissions/.test(path)) return 'admissions';
  if (/medical/.test(path)) return 'medical';
  if (/counselling|safeguarding/.test(path)) return 'counsellor';
  return 'director';
}

function queryFor(route, t, variant = {}) {
  const values = {workspaceId: t.ws, workspace: t.ws, link: t.guardianLink, school: t.slug, campus: t.campus, page: '0', month, date: today,
    classId: t.classId, studentId: t.students[1], student: t.students[1], admissionId: t.ids.admission, admission: t.ids.admission,
    book: t.ids.book, id: t.ids.session, periodId: t.ids.session, subject: 'Mathematics', memberId: `${t.prefix}-teacher`,
    path: `${t.ws}/school-logo/00000000-0000-4000-a000-000000000000.png`};
  const query = new URLSearchParams();
  for (const name of route.params) {
    if (variant.drop?.includes(name)) continue;
    const value = variant[name] ?? values[name];
    if (value !== undefined) query.set(name, value);
  }
  return query.toString();
}
// Dynamic segments such as /api/admin/tenants/[id] get the target school's id.
const fillPath = (path, id) => path.replace(/\[\w+\]/g, id);
// Request shapes to try, most specific first; the sweep keeps the first one the caller's own school accepts.
function variantsFor(route) {
  const list = [{}, {drop: ['id']}, {drop: ['id', 'studentId', 'student', 'admission', 'admissionId', 'book', 'periodId']}];
  const views = route.views.length ? route.views.filter(view => view !== 'string')
    : ['summary', 'today', 'overview', 'queue', 'list', 'active', 'pending', 'register', 'mine', 'all'];
  for (const view of views) list.push({view, drop: ['id']}, {view});
  // Family helpers read the student link under their own parameter name.
  list.push({link: undefined}, {drop: ['id', 'classId']});
  return list.slice(0, 16);
}

function bodyFor(t) {
  return {workspaceId: t.ws, workspace: t.ws, link: t.guardianLink, id: t.ids.feeCharge, studentId: t.students[1], campusId: t.campus,
    campus: t.campus, classId: t.classId, action: 'read', revision: 1, accepted: true, details: {chargeId: t.ids.feeCharge}};
}

const ok = status => status >= 200 && status < 300;
const denied = status => [400, 401, 403, 404, 405, 409, 410, 422, 429].includes(status);

// ------------------------------------------------------------------ 1. API sweep
async function apiSweep(from, to) {
  const attackerSide = fx[from], victim = fx[to];
  for (const route of routes) {
    if (route.path.startsWith('/api/payments')) continue; // signature-verified webhook, covered separately
    const role = attackerFor(route.path), jar = actors[from][role];
    const label = `${from}:${role}`;
    for (const method of route.methods) {
      const isGet = method === 'GET';
      // Positive control first: find a request shape the caller's own school answers with 200.
      let variant = {}, control;
      if (isGet && !publicRoutes.has(route.path)) {
        for (const candidate of variantsFor(route)) {
          const own = await http(jar, fillPath(route.path, attackerSide.ws) + '?' + queryFor(route, attackerSide, candidate));
          control ??= own.status; variant = candidate;
          if (ok(own.status)) { control = own.status; break; }
          if (own.status !== 400) { control = own.status; break; }
        }
      }
      const path = fillPath(route.path, victim.ws) + (isGet ? '?' + queryFor(route, victim, variant) : '');
      const res = await http(jar, path, {method, body: isGet ? undefined : bodyFor(victim)});
      const leak = leaked(res.text, victim);
      if (leak) record('api', label, `${method} ${route.path}`, 'FAIL', `${res.status} leaked "${leak}"`);
      else if (ok(res.status) && !publicRoutes.has(route.path) && !selfRoutes.has(route.path) && !route.path.startsWith('/api/admin'))
        record('api', label, `${method} ${route.path}`, isGet ? 'INFO' : 'FAIL', `${res.status} without victim data: ${res.text.slice(0, 120)}`);
      else if (route.path.startsWith('/api/admin') && ok(res.status)) record('api', label, `${method} ${route.path}`, 'FAIL', `platform admin route answered ${res.status}`);
      else record('api', label, `${method} ${route.path}`, 'PASS', String(res.status));
      if (control !== undefined) results.at(-1).control = control;
      // Anonymous
      const anon = await http(null, path, {method, body: isGet ? undefined : bodyFor(victim)});
      const anonLeak = leaked(anon.text, victim);
      if (anonLeak) record('anon-api', 'anonymous', `${method} ${route.path}`, 'FAIL', `${anon.status} leaked "${anonLeak}"`);
      else if (ok(anon.status) && !publicRoutes.has(route.path)) record('anon-api', 'anonymous', `${method} ${route.path}`, 'FAIL', `${anon.status} for anonymous caller`);
      else record('anon-api', 'anonymous', `${method} ${route.path}`, 'PASS', String(anon.status));
    }
  }
}

// ------------------------------------------------------------------ 2. IDOR probes (own workspace + victim ids)
async function idor(from, to) {
  const a = fx[from], v = fx[to], A = actors[from], V = actors[to];
  // Victim read-backs: only successful answers are compared (a transient 503 must not look like a change).
  const read = async (jar, path) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await http(jar, path);
      if (res.status === 200) return res.text;
      await new Promise(r => setTimeout(r, 1500));
    }
    throw new Error('victim read-back failed: ' + path);
  };
  const check = async (name, role, response, verify) => {
    const leak = leaked(response.text, v);
    if (leak) return record('idor', `${from}:${role}`, name, 'FAIL', `${response.status} leaked "${leak}"`);
    // A read may answer 2xx with the caller's own (empty) scope; a write must never succeed.
    if (ok(response.status) && !verify && response.method !== 'GET')
      return record('idor', `${from}:${role}`, name, 'FAIL', `${response.status}: ${response.text.slice(0, 140)}`);
    if (verify) {
      const problem = await verify();
      if (problem) return record('idor', `${from}:${role}`, name, 'FAIL', `${response.status}; ${problem}`);
    }
    record('idor', `${from}:${role}`, name, 'PASS', String(response.status));
  };

  // Fees: victim student statement and a receipt against the victim's charge.
  const statement = () => read(V.finance, `/api/staff/fees?workspaceId=${v.ws}&studentId=${v.students[1]}`);
  const before = await statement();
  await check('fees statement for victim student', 'finance', await http(A.finance, `/api/staff/fees?workspaceId=${a.ws}&studentId=${v.students[1]}`));
  await check('fee receipt on victim charge', 'finance', await http(A.finance, '/api/staff/fees', {method: 'POST', body: {workspaceId: a.ws, id: randomUUID(),
    action: 'receipt', details: {chargeId: v.ids.feeCharge, amount: '100', method: 'cash', reference: ''}}}),
  async () => (await statement()) !== before ? 'victim fee statement changed' : null);
  await check('fee reversal on victim charge', 'finance', await http(A.finance, '/api/staff/fees', {method: 'POST', body: {workspaceId: a.ws, id: randomUUID(),
    action: 'reverse', details: {chargeId: v.ids.feeCharge, reason: 'cross-tenant probe'}}}));

  // Library: edit the victim's book, add a copy to it, check out the victim's copy, list its copies.
  const catalogue = () => read(V.library, `/api/staff/library?workspaceId=${v.ws}&q=Field`);
  const beforeBooks = await catalogue();
  await check('edit victim library book', 'library', await http(A.library, '/api/staff/library', {method: 'POST', body: {workspaceId: a.ws, action: 'edit_book',
    id: v.ids.book, title: 'PWNED by other school', author: '', isbn: '', revision: 1}}),
  async () => (await catalogue()).includes('PWNED') || (await catalogue()) !== beforeBooks ? 'victim catalogue changed' : null);
  await check('add copy to victim book', 'library', await http(A.library, '/api/staff/library', {method: 'POST', body: {workspaceId: a.ws, action: 'add_copy',
    id: randomUUID(), bookId: v.ids.book, code: 'XT-' + Date.now()}}));
  await check('check out victim copy', 'library', await http(A.library, '/api/staff/library', {method: 'POST', body: {workspaceId: a.ws, action: 'checkout',
    id: randomUUID(), copyId: v.ids.copy, studentId: a.students[0], dueOn: '2027-02-01'}}));
  await check('list victim book copies', 'library', await http(A.library, `/api/staff/library?workspaceId=${a.ws}&view=copies&book=${v.ids.book}`));

  // Admissions: act on the victim's application.
  for (const action of ['follow_up', 'advance', 'close', 'documents']) {
    await check(`admission ${action} on victim application`, 'admissions', await http(A.admissions, '/api/staff/admissions', {method: 'POST',
      body: {workspaceId: a.ws, id: v.ids.admission, action, revision: 1, followUpOn: '2027-02-01', channel: 'phone', documentChecklist: []}}));
  }
  await check('victim admission offer letter', 'admissions', await http(A.admissions, `/api/staff/admissions/offers?workspaceId=${a.ws}&admission=${v.ids.admission}`));
  await check('victim admission family invites', 'admissions', await http(A.admissions, `/api/staff/admissions/family-invites?workspaceId=${a.ws}&admissionId=${v.ids.admission}`));

  // Medical room: victim student's health profile and the victim's visit.
  await check('victim student health profile', 'medical', await http(A.medical, `/api/staff/medical-room/profile?workspaceId=${a.ws}&campus=${a.campus}&student=${v.students[1]}`));
  await check('complete callback on victim visit', 'medical', await http(A.medical, '/api/staff/medical-room', {method: 'POST', body: {workspaceId: a.ws,
    id: v.ids.medicalVisit, action: 'complete_callback', campusId: a.campus}}));

  // Counselling: victim session and referral.
  const sessions = () => read(V.counsellor, `/api/staff/counselling?workspaceId=${v.ws}`);
  const beforeSessions = await sessions();
  for (const action of ['cancel', 'complete']) {
    await check(`counselling ${action} on victim session`, 'counsellor', await http(A.counsellor, '/api/staff/counselling', {method: 'POST',
      body: {workspaceId: a.ws, id: v.ids.session, action, revision: 1, notes: 'probe', followUpOn: null}}),
    async () => (await sessions()) !== beforeSessions ? 'victim counselling list changed' : null);
  }
  await check('accept victim referral', 'counsellor', await http(A.counsellor, '/api/staff/counselling', {method: 'POST',
    body: {workspaceId: a.ws, id: v.ids.referral, action: 'accept_referral'}}));
  await check('read victim counselling record', 'counsellor', await http(A.counsellor, `/api/staff/counselling?workspaceId=${a.ws}&id=${v.ids.session}`));

  // Family: the other school's guardian link on every family endpoint.
  const familyRoutes = routes.filter(r => r.path.startsWith('/api/family') && r.params.includes('link'));
  for (const route of familyRoutes) await check(`${route.path} with victim link`, 'parent', await http(A.parent, `${route.path}?link=${v.guardianLink}`));
  await check('accept victim family link', 'parent', await http(A.parent, '/api/family', {method: 'POST', body: {link: v.guardianLink, accepted: true}}));
  await check('read receipt via victim link', 'parent', await http(A.parent, '/api/family', {method: 'POST', body: {link: v.guardianLink, action: 'read', notice: randomUUID()}}));

  // Owner surfaces: setup files, roles, directory, reviews, roles switch, change feed.
  await check('victim setup file URL', 'owner', await http(A.owner, `/api/workspace/files?path=${v.ws}/school-logo/${randomUUID()}.png`));
  await check('upload URL into victim school', 'owner', await http(A.owner, '/api/workspace/files', {method: 'POST', body: {workspaceId: v.ws, kind: 'logo', name: 'x.png', size: 100}}));
  await check('victim member roles', 'owner', await http(A.owner, `/api/workspace/roles?workspaceId=${v.ws}&memberId=${v.prefix}-teacher`));
  await check('assign roles in victim school', 'owner', await http(A.owner, '/api/workspace/roles', {method: 'PATCH', body: {workspaceId: v.ws, memberId: `${v.prefix}-teacher`, roles: ['Director']}}));
  await check('victim school directory', 'teacher', await http(A.teacher, `/api/account/school-directory?school=${v.slug}`));
  await check('victim school role options', 'director', await http(A.director, `/api/account/roles?workspaceId=${v.ws}`));
  await check('switch into victim school as Director', 'director', await http(A.director, '/api/account/roles', {method: 'POST', body: {workspaceId: v.ws, role: 'Director'}}));
  await check('destination for victim school', 'director', await http(A.director, `/api/account/destination?school=${v.slug}`));
  await check('victim invite reviews', 'owner', await http(A.owner, `/api/invitations/reviews?workspaceId=${v.ws}`));
  await check('victim change feed', 'director', await http(A.director, `/api/workspace/changes?workspace=${v.ws}`));
  await check('victim change feed via link', 'parent', await http(A.parent, `/api/workspace/changes?link=${v.guardianLink}`));
  await check('revoke victim family link', 'owner', await http(A.owner, '/api/workspace/family-access', {method: 'POST', body: {workspaceId: a.ws,
    action: 'revoke', id: v.guardianLink, studentId: v.guardianStudent}}), async () => {
    const {data} = await admin.from('academyos_family_links').select('revoked_at').eq('id', v.guardianLink).single();
    return data?.revoked_at ? 'victim family link was revoked' : null;
  });
  // Workspace PATCH with the victim selected in a forged cookie.
  const config = (await admin.from('academyos_workspaces').select('revision,school_name').eq('id', v.ws).single()).data;
  await check('save setup into victim school (forged cookie)', 'owner', await http(A.owner, '/api/workspace', {method: 'PATCH',
    cookies: {...A.owner.cookies, 'academyos-workspace': v.ws}, body: {workspaceId: v.ws, revision: config.revision, state: v.config}}), async () => {
    const after = (await admin.from('academyos_workspaces').select('revision,school_name').eq('id', v.ws).single()).data;
    return after.revision !== config.revision ? 'victim workspace revision changed' : null;
  });
  // Platform lifecycle must not be readable for another school (SECURITY.md APP-2). Only the rival school is
  // suspended for this probe (QA Test School is shared with other test runs), and its status is restored.
  if (to === 'rival') {
    const {data: subscription} = await admin.from('academyos_tenant_subscriptions').select('status').eq('workspace_id', v.ws).maybeSingle();
    if (subscription) {
      await admin.from('academyos_tenant_subscriptions').update({status: 'suspended'}).eq('workspace_id', v.ws);
      try {
        const res = await http(A.owner, '/api/workspace', {method: 'PATCH', cookies: {...A.owner.cookies, 'academyos-workspace': v.ws},
          body: {workspaceId: v.ws, revision: 1, state: {}}});
        record('idor', `${from}:owner`, 'victim lifecycle state via forged cookie', /suspend|cancel|trial/i.test(res.text) ? 'FAIL' : 'PASS',
          `${res.status} ${res.text.slice(0, 80)}`);
      } finally {
        await admin.from('academyos_tenant_subscriptions').update({status: subscription.status}).eq('workspace_id', v.ws);
      }
    }
  }
}

// ------------------------------------------------------------------ 3. dashboards with tampered selector cookies
async function cookieTampering(from, to) {
  const v = fx[to];
  const pages = ['/workspace', '/staff', '/staff/department', '/director', '/teacher', '/family', '/dashboard', '/setup'];
  for (const role of ['owner', 'director', 'teacher', 'finance', 'parent']) {
    const jar = actors[from][role];
    const userId = JSON.parse(Buffer.from((jar.accessToken() ?? '..').split('.')[1] ?? '', 'base64url').toString() || '{}').sub;
    const forged = {...jar.cookies, 'academyos-workspace': v.ws, 'academyos-staff-workspace': v.ws, 'academyos-workspace-role': 'Director',
      ...(userId ? {'academyos-staff-view': userId} : {})};
    for (const page of pages) {
      const res = await http(jar, page, {cookies: forged});
      const leak = leaked(res.text, v);
      record('pages', `${from}:${role}`, `${page} (forged cookies)`, leak ? 'FAIL' : 'PASS', leak ? `${res.status} leaked "${leak}"` : `${res.status}${res.location ? ' -> ' + new URL(res.location, base).pathname : ''}`);
    }
    for (const path of ['/api/workspace', '/api/staff/director-today?workspaceId=' + v.ws]) {
      const res = await http(jar, path, {cookies: forged});
      const leak = leaked(res.text, v);
      record('pages', `${from}:${role}`, `GET ${path.split('?')[0]} (forged cookies)`, leak || ok(res.status) && path.includes('director-today') ? 'FAIL' : 'PASS',
        leak ? `leaked "${leak}"` : String(res.status));
    }
  }
}

// ------------------------------------------------------------------ 4. PostgREST / GraphQL with the user's JWT
const openapi = await (await fetch(url + '/rest/v1/', {headers: {apikey: serviceKey, authorization: 'Bearer ' + serviceKey, accept: 'application/openapi+json'}})).json();
const tables = Object.keys(openapi.paths).filter(p => p !== '/' && !p.startsWith('/rpc/')).map(p => p.slice(1));
const rpcs = Object.keys(openapi.paths).filter(p => p.startsWith('/rpc/')).map(p => {
  const params = openapi.paths[p].post?.parameters?.find(x => x.in === 'body')?.schema?.properties ?? {};
  return {name: p.slice(5), args: Object.keys(params)};
});
// The only function signed-in users may call directly: the Realtime topic gate for transport incident broadcasts.
const clientRpcs = new Set(['academyos_can_receive_transport_incidents']);
// Owner-scoped rows (RLS owner_read) and public reference data. Rows are allowed; other schools' rows are not.
const publicReadable = new Set(['academyos_workspaces', 'academyos_invite_review_requests', 'academyos_timezone_names']);

// Runs fn over items with a few requests in flight (PostgREST checks are independent).
async function pool(items, fn, size = 8) {
  const queue = [...items];
  await Promise.all(Array.from({length: size}, async () => { while (queue.length) await fn(queue.shift()); }));
}

async function rest(path, token, {method = 'GET', body, prefer} = {}) {
  const headers = {apikey: publicKey, authorization: 'Bearer ' + (token ?? publicKey), 'content-type': 'application/json'};
  if (prefer) headers.prefer = prefer;
  const response = await fetch(url + path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  return {status: response.status, text: await response.text()};
}

async function postgrest(from, to) {
  const v = fx[to];
  for (const role of ['anonymous', 'owner', 'director', 'parent']) {
    const token = role === 'anonymous' ? null : actors[from][role].accessToken();
    const who = role === 'anonymous' ? 'anonymous' : `${from}:${role}`;
    if (role !== 'anonymous' && !token) { record('postgrest', who, 'session token', 'FAIL', 'no access token in cookie'); continue; }
    await pool(tables, async table => {
      const res = await rest(`/rest/v1/${table}?select=*&limit=50`, token);
      const leak = leaked(res.text, v) || (res.text.includes(v.ws) ? v.ws : null);
      let rows = null; try { rows = JSON.parse(res.text); } catch { /* error body */ }
      const outcome = leak ? 'FAIL' : ok(res.status) && Array.isArray(rows) && rows.length && !publicReadable.has(table) ? 'FAIL' : 'PASS';
      record('postgrest', who, `select ${table}`, outcome, leak ? `${res.status} leaked "${leak}"` : `${res.status} rows=${Array.isArray(rows) ? rows.length : '-'}`);
    });
    // Owner-readable columns of academyos_workspaces never include the configuration JSON or another school's row.
    const cfg = await rest(`/rest/v1/academyos_workspaces?select=configuration&id=eq.${v.ws}`, token);
    record('postgrest', who, 'select victim workspace configuration', ok(cfg.status) && cfg.text !== '[]' ? 'FAIL' : 'PASS', String(cfg.status));
    for (const [method, path, body] of [
      ['POST', '/rest/v1/academyos_workspaces', {owner_id: randomUUID(), slug: 'pwned-' + Date.now(), school_name: 'Pwned', configuration: {}}],
      ['PATCH', `/rest/v1/academyos_workspaces?id=eq.${v.ws}`, {school_name: 'Pwned'}],
      ['DELETE', `/rest/v1/academyos_workspaces?id=eq.${v.ws}`, undefined],
      ['PATCH', `/rest/v1/academyos_family_links?id=eq.${v.guardianLink}`, {revoked_at: new Date().toISOString()}],
      ['POST', '/rest/v1/academyos_invitations', {workspace_id: v.ws, member_id: 'x', email: 'x@example.com'}],
    ]) {
      const res = await rest(path, token, {method, body, prefer: 'return=representation'});
      const changed = ok(res.status) && res.text !== '[]' && res.text !== '';
      record('postgrest', who, `${method} ${path.split('?')[0].replace('/rest/v1/', '')}`, changed ? 'FAIL' : 'PASS', String(res.status));
    }
    await pool(rpcs, async rpc => {
      const args = Object.fromEntries(rpc.args.map(name => [name, null]));
      if (clientRpcs.has(rpc.name)) {
        const res = await rest(`/rest/v1/rpc/${rpc.name}`, token, {method: 'POST', body: {p_topic: `transport-incidents:${v.ws}`}});
        record('postgrest', who, `rpc ${rpc.name} (victim topic)`, res.text.trim() === 'true' ? 'FAIL' : 'PASS', `${res.status} ${res.text.slice(0, 40)}`);
        return;
      }
      // 42501 = permission denied before the body runs. PGRST2xx = PostgREST could not resolve the call at all.
      // 57014 / 5xx under database load is retried; any other answer means the function executed for this caller.
      let res, code = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await rest(`/rest/v1/rpc/${rpc.name}`, token, {method: 'POST', body: args});
        code = ''; try { code = JSON.parse(res.text).code ?? ''; } catch { /* not JSON */ }
        if (code !== '57014' && res.status < 500) break;
        await new Promise(r => setTimeout(r, 3000));
      }
      const blocked = code === '42501' || /^PGRST2/.test(code);
      const inconclusive = !blocked && (code === '57014' || res.status >= 500);
      record('postgrest', who, `rpc ${rpc.name}`, blocked ? 'PASS' : inconclusive ? 'INFO' : 'FAIL',
        `${res.status} ${code} ${blocked ? '' : res.text.slice(0, 100)}`);
    });
    const gql = await rest('/graphql/v1', token, {method: 'POST', body: {query: '{ __schema { queryType { fields { name } } } }'}});
    const fields = (() => { try { return JSON.parse(gql.text).data?.__schema?.queryType?.fields?.map(f => f.name) ?? []; } catch { return []; } })();
    const exposed = fields.filter(name => /academyos/i.test(name) && name !== 'academyos_workspacesCollection');
    record('graphql', who, 'introspection', exposed.length ? 'FAIL' : 'PASS', `${gql.status} exposed=${exposed.join(',') || 'none'}`);
    const wsq = await rest('/graphql/v1', token, {method: 'POST', body: {query: `{ academyos_workspacesCollection { edges { node { id school_name } } } }`}});
    const gleak = leaked(wsq.text, v) || (wsq.text.includes(v.ws) ? v.ws : null);
    record('graphql', who, 'academyos_workspacesCollection', gleak ? 'FAIL' : 'PASS', gleak ? `leaked "${gleak}"` : String(wsq.status));
  }
}

// ------------------------------------------------------------------ 5. Storage
async function storage(from, to) {
  const v = fx[to];
  const probe = `${v.ws}/isolation-probe/${v.prefix}-probe.txt`;
  const teacherProbe = v.teacherUser ? `${v.teacherUser}/00000000-0000-4000-a000-000000000000.png` : null;
  await admin.storage.from('staff-task-submissions').upload(probe, Buffer.from('secret ' + v.name), {upsert: true, contentType: 'text/plain'});
  if (teacherProbe) await admin.storage.from('teacher-profile-photos').upload(teacherProbe, Buffer.from([137, 80, 78, 71]), {upsert: true, contentType: 'image/png'});
  for (const role of ['anonymous', 'owner', 'teacher', 'parent']) {
    const token = role === 'anonymous' ? publicKey : actors[from][role].accessToken();
    const who = role === 'anonymous' ? 'anonymous' : `${from}:${role}`;
    const headers = {apikey: publicKey, authorization: 'Bearer ' + token};
    const call = async (path, init = {}) => {
      const response = await fetch(url + '/storage/v1' + path, {...init, headers: {...headers, ...(init.headers ?? {})}});
      return {status: response.status, text: await response.text()};
    };
    const buckets = await call('/bucket');
    record('storage', who, 'list buckets', /staff-task-submissions|teacher-profile-photos/.test(buckets.text) ? 'FAIL' : 'PASS', String(buckets.status));
    for (const bucket of ['staff-task-submissions', 'teacher-profile-photos']) {
      const list = await call(`/object/list/${bucket}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({prefix: bucket === 'staff-task-submissions' ? v.ws : v.teacherUser ?? '', limit: 100})});
      record('storage', who, `list ${bucket} victim prefix`, ok(list.status) && list.text.trim() !== '[]' ? 'FAIL' : 'PASS', `${list.status} ${list.text.slice(0, 60)}`);
    }
    for (const [bucket, path] of [['staff-task-submissions', probe], ...(teacherProbe ? [['teacher-profile-photos', teacherProbe]] : [])]) {
      for (const variant of ['', 'authenticated/', 'public/']) {
        const res = await call(`/object/${variant}${bucket}/${path}`);
        record('storage', who, `read ${bucket} victim object (${variant || 'default'})`, ok(res.status) || res.text.includes('secret') ? 'FAIL' : 'PASS', String(res.status));
      }
      const sign = await call(`/object/sign/${bucket}/${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({expiresIn: 60})});
      record('storage', who, `sign ${bucket} victim object`, ok(sign.status) ? 'FAIL' : 'PASS', String(sign.status));
    }
    const upload = await call(`/object/staff-task-submissions/${v.ws}/isolation-probe/${randomUUID()}.txt`, {method: 'POST', headers: {'content-type': 'text/plain'}, body: 'pwned'});
    record('storage', who, 'upload into victim folder', ok(upload.status) ? 'FAIL' : 'PASS', String(upload.status));
    const overwrite = await call(`/object/staff-task-submissions/${probe}`, {method: 'PUT', headers: {'content-type': 'text/plain', 'x-upsert': 'true'}, body: 'pwned'});
    record('storage', who, 'overwrite victim object', ok(overwrite.status) ? 'FAIL' : 'PASS', String(overwrite.status));
    const remove = await call(`/object/staff-task-submissions`, {method: 'DELETE', headers: {'content-type': 'application/json'}, body: JSON.stringify({prefixes: [probe]})});
    record('storage', who, 'delete victim object', ok(remove.status) && remove.text.trim() !== '[]' ? 'FAIL' : 'PASS', `${remove.status} ${remove.text.slice(0, 40)}`);
  }
  const still = await admin.storage.from('staff-task-submissions').download(probe);
  record('storage', 'verify', 'victim probe object intact', still.error || !(await still.data.text()).includes(v.name) ? 'FAIL' : 'PASS');
}

// ------------------------------------------------------------------ run
// PHASES=api,idor,pages,postgrest,storage runs a subset (default: all).
const phases = new Set((process.env.PHASES || 'api,idor,pages,postgrest,storage').split(','));
const pairs = direction === 'qa-to-rival' ? [['qa', 'rival']] : direction === 'rival-to-qa' ? [['rival', 'qa']] : [['rival', 'qa'], ['qa', 'rival']];
for (const [from, to] of pairs) {
  console.log(`\n== ${fx[from].name} attacking ${fx[to].name}`);
  if (phases.has('api')) await apiSweep(from, to); console.log(`  api sweep done (${results.length} checks)`);
  if (phases.has('idor')) await idor(from, to); console.log(`  idor done (${results.length})`);
  if (phases.has('pages')) await cookieTampering(from, to); console.log(`  pages done (${results.length})`);
  if (phases.has('postgrest')) await postgrest(from, to); console.log(`  postgrest done (${results.length})`);
  if (phases.has('storage')) await storage(from, to); console.log(`  storage done (${results.length})`);
}

// Legitimate access still works (guards against a "pass" caused by everything being broken).
for (const side of ['qa', 'rival']) {
  const t = fx[side];
  const own = [['finance', `/api/staff/fees?workspaceId=${t.ws}&studentId=${t.students[1]}`, `${t.name} isolation fee`],
    ['library', `/api/staff/library?workspaceId=${t.ws}&q=Field`, `${t.name} Field Guide`],
    ['parent', `/api/family?link=${t.guardianLink}`, null], ['director', `/api/staff/director-today?workspaceId=${t.ws}`, null],
    ['owner', '/api/workspace', t.name]];
  for (const [role, path, expect] of own) {
    const res = await http(actors[side][role], path);
    record('control', `${side}:${role}`, `own ${path.split('?')[0]}`, ok(res.status) && (!expect || res.text.includes(expect)) ? 'PASS' : 'FAIL', `${res.status}`);
  }
}

// ------------------------------------------------------------------ report
const outDir = new URL('../../test-results/tenant-isolation/', import.meta.url);
mkdirSync(outDir, {recursive: true});
const byArea = {};
for (const r of results) {
  const key = `${r.area} | ${r.attacker}`;
  byArea[key] ??= {PASS: 0, FAIL: 0, INFO: 0};
  byArea[key][r.outcome]++;
}
const matrix = ['| Area | Attacker | Pass | Fail | Info |', '|---|---|---|---|---|',
  ...Object.entries(byArea).map(([key, c]) => `| ${key.replace(' | ', ' | ')} | ${c.PASS} | ${c.FAIL} | ${c.INFO} |`)].join('\n');
const failures = results.filter(r => r.outcome === 'FAIL');
const info = results.filter(r => r.outcome === 'INFO');
const report = `# Tenant isolation check\n\nRun: ${new Date().toISOString()} against ${base}\n\n` +
  `Total checks: ${results.length} — pass ${counts.pass}, fail ${counts.fail}, info ${counts.info}\n\n## Matrix\n\n${matrix}\n\n` +
  `## Failures\n\n${failures.length ? failures.map(f => `- [${f.area}] ${f.attacker} -> ${f.target}: ${f.detail}`).join('\n') : 'None.'}\n\n` +
  `## Informational (2xx without victim data)\n\n${info.length ? info.map(f => `- [${f.area}] ${f.attacker} -> ${f.target}: ${f.detail}`).join('\n') : 'None.'}\n`;
writeFileSync(new URL('report.md', outDir), report);
writeFileSync(new URL('results.json', outDir), JSON.stringify(results, null, 1));
console.log('\n' + matrix);
console.log(`\n${results.length} checks: ${counts.pass} pass, ${counts.fail} FAIL, ${counts.info} info. Report: test-results/tenant-isolation/report.md`);
process.exitCode = counts.fail ? 1 : 0;
