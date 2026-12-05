// Live sync check: proves dashboards are interconnected. Reader dashboards stay open (no reload) while a writer
// in another browser context saves a change through the same API the UI uses. Each reader must silently refetch
// the dependent panel and show the new data within the deadline (default 6.5 s), without navigating.
// Also checks that the change feed refuses another school's id (tenant isolation).
// Usage: BASE_URL=http://127.0.0.1:3013 node scripts/qa/live-sync-check.mjs [scenario...] [--deadline=6500]
import {chromium} from 'playwright';
import {randomUUID} from 'node:crypto';
import {liveBase as base, qaPassword} from './live-session.mjs';

// Signs in through the same endpoint as the login form, then opens the role's home directly (an account that owns
// several schools would otherwise stop at the school chooser on /dashboard).
async function enter(page, address, home) {
  const blank = base + '/__qa-sign-in';
  await page.route(blank, route => route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>qa</title>'}));
  await page.goto(blank, {waitUntil: 'load', timeout: 30000});
  await page.unroute(blank);
  for (let attempt = 1; ; attempt++) {
    const result = await page.evaluate(async body => {
      const response = await fetch('/api/account/entry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      return {status: response.status, error: (await response.json().catch(() => ({}))).error};
    }, {action: 'sign-in', email: address, password: qaPassword});
    if (result.status === 200) break;
    if (attempt >= 4) throw new Error(`sign-in ${address} -> ${result.status} ${result.error ?? ''}`);
    await page.waitForTimeout(3000 * attempt);
  }
  await page.goto(base + home, {waitUntil: 'domcontentloaded', timeout: 120000});
  return new URL(page.url()).pathname;
}

const args = process.argv.slice(2);
const option = (name, fallback) => (args.find(arg => arg.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=')[1];
const only = args.filter(arg => !arg.startsWith('--'));
const deadline = Number(option('deadline', 6500));
const email = role => `${role}@qa.academyos.test`;
const busy = '[aria-busy="true"], .app-loading, .app-skeleton, .workspace-loading-shell';

const browser = await chromium.launch({channel: 'msedge'});
const sessions = new Map();
const results = [];

async function session(role, path) {
  if (!sessions.has(role)) {
    const context = await browser.newContext({viewport: {width: 1440, height: 900}});
    const page = await context.newPage();
    await enter(page, email(role), path || '/dashboard');
    sessions.set(role, {context, page});
  }
  const entry = sessions.get(role);
  if (path) {
    await entry.page.goto(base + path, {waitUntil: 'domcontentloaded', timeout: 120000});
    await entry.page.waitForFunction(selector => !document.querySelector(selector), busy, {timeout: 30000}).catch(() => {});
    await entry.page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => {});
    await entry.page.waitForTimeout(800);
  }
  return entry;
}

async function api(page, url, method = 'GET', body) {
  return page.evaluate(async ({url, method, body}) => {
    const response = await fetch(url, {method, headers: body ? {'Content-Type': 'application/json'} : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'});
    return {status: response.status, body: await response.json().catch(() => ({}))};
  }, {url, method, body});
}

// A family account can be linked to students in several schools; show the QA school's student.
async function chooseQaSchool(page) {
  const select = page.locator('.family-switch select');
  if (!await select.count()) return;
  const value = await select.evaluate(element => [...element.options].find(option => option.textContent.includes('QA Test School'))?.value);
  if (!value || value === await select.inputValue()) return;
  await select.selectOption(value);
  await page.waitForFunction(selector => !document.querySelector(selector), busy, {timeout: 30000}).catch(() => {});
  await page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => {});
  await page.waitForTimeout(800);
}

const text = (page, selector) => page.evaluate(selector => (document.querySelector(selector)?.innerText ?? '').replace(/\s+/g, ' ').trim(), selector);

// Opens the readers, runs the write, then waits for every reader to refetch `endpoint` and (optionally) change text.
async function scenario(name, readers, write) {
  if (only.length && !only.includes(name)) return;
  const watchers = [];
  for (const reader of readers) {
    const entry = await session(reader.role, reader.path);
    if (reader.role === 'parent' || reader.role === 'student') await chooseQaSchool(entry.page);
    const before = await text(entry.page, reader.selector);
    // A full reload would drop this marker; client-side refreshes keep it.
    await entry.page.evaluate(() => { window.__liveSyncMarker = 'kept'; });
    const watch = {reader, entry, before, refetchAt: 0, changedAt: 0, startedAt: 0};
    watch.listener = response => {
      const url = response.url().replace(base, '');
      if (watch.writtenAt && !watch.refetchAt && reader.endpoints.some(prefix => url.startsWith(prefix))) watch.refetchAt = Date.now();
    };
    entry.page.on('response', watch.listener);
    watchers.push(watch);
  }
  let note = '';
  const startedAt = Date.now();
  for (const watch of watchers) watch.startedAt = startedAt;
  try { note = await write(); } catch (error) { note = 'WRITE FAILED ' + error.message; }
  const written = Date.now();
  for (const watch of watchers) watch.writtenAt = written;
  while (Date.now() - written < deadline && watchers.some(watch => !watch.refetchAt || (watch.reader.expectText !== false && !watch.changedAt))) {
    for (const watch of watchers) {
      if (watch.reader.expectText === false || watch.changedAt) continue;
      const now = await text(watch.entry.page, watch.reader.selector).catch(() => watch.before);
      if (now !== watch.before && (!watch.reader.contains || now.includes(watch.reader.contains))) watch.changedAt = Date.now();
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  for (const watch of watchers) {
    watch.entry.page.off('response', watch.listener);
    const reloaded = await watch.entry.page.evaluate(() => window.__liveSyncMarker !== 'kept').catch(() => true);
    const ok = !note.startsWith('WRITE FAILED') && watch.refetchAt && (watch.reader.expectText === false || watch.changedAt) && !reloaded;
    const latency = Math.max(watch.refetchAt, watch.changedAt) - written;
    results.push({scenario: name, reader: watch.reader.label, ok: Boolean(ok), refetchMs: watch.refetchAt ? watch.refetchAt - written : null,
      changedMs: watch.changedAt ? watch.changedAt - written : null, reloaded, note});
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(12)} ${watch.reader.label.padEnd(34)} refetch ${watch.refetchAt ? watch.refetchAt - written + 'ms' : '-'}  ui ${watch.changedAt ? watch.changedAt - written + 'ms' : watch.reader.expectText === false ? 'n/a' : '-'}${reloaded ? '  (page reloaded!)' : ''}${ok ? '' : '  ' + note}  ${ok ? latency + 'ms' : ''}`);
  }
}

// Resolve the QA school id from the change feed's own access check via the finance session.
const finance = await session('finance', '/staff');
const workspaceId = process.env.QA_WORKSPACE_ID || await finance.page.evaluate(() => {
  const link = [...document.querySelectorAll('[data-workspace-id]')][0];
  return link?.getAttribute('data-workspace-id') ?? null;
}) || '82a94828-1f37-47fa-b1a6-fb8ca0638f97';
const today = (await api(finance.page, '/api/staff/fees?' + new URLSearchParams({workspaceId}))).body;
const aarav = today.students?.find(student => /aarav/i.test(student.name));

await scenario('fees', [
  {role: 'director', path: '/director/fee-collection', label: 'director fee collection', selector: '.app-content-scroll, main', endpoints: ['/api/staff/fees']},
  {role: 'parent', path: '/family', label: 'family fee statement', selector: '#family-fees', endpoints: ['/api/family/fees']},
], async () => {
  if (!aarav) throw new Error('Aarav Mehta is not on the finance roster');
  const chargeId = randomUUID();
  const charge = await api(finance.page, '/api/staff/fees', 'POST', {workspaceId, id: chargeId, action: 'charge', details: {title: 'Live sync check ' + new Date().toISOString().slice(11, 19), studentId: aarav.id, amount: '1', dueOn: today.today}});
  if (charge.status !== 200) throw new Error('charge ' + charge.status + ' ' + (charge.body.error ?? ''));
  const receipt = await api(finance.page, '/api/staff/fees', 'POST', {workspaceId, id: randomUUID(), action: 'receipt', details: {chargeId, amount: '1', method: 'cash', reference: ''}});
  if (receipt.status !== 200) throw new Error('receipt ' + receipt.status + ' ' + (receipt.body.error ?? ''));
  return 'charge + receipt of 1';
});

await scenario('admissions', [
  {role: 'director', path: '/director/admissions-pipeline', label: 'director admissions pipeline', selector: '.app-content-scroll, main', endpoints: ['/api/staff/admissions']},
  {role: 'front-office', path: '/staff', label: 'front office admissions board', selector: '#staff-admissions', endpoints: ['/api/staff/admissions']},
], async () => {
  const writer = await session('admissions', '/staff');
  const stamp = Date.now().toString(36);
  const created = await api(writer.page, '/api/staff/admissions', 'POST', {workspaceId, id: randomUUID(), revision: 0, action: 'create',
    values: {studentName: 'Live Sync ' + stamp, guardianName: 'QA Guardian', email: `livesync-${stamp}@qa.academyos.test`, grade: 'Grade 6', source: 'QA live sync'}});
  if (created.status !== 200) throw new Error('enquiry ' + created.status + ' ' + (created.body.error ?? ''));
  return 'enquiry Live Sync ' + stamp;
});

await scenario('attendance', [
  {role: 'director', path: '/director', label: 'director today (attendance)', selector: '.app-content-scroll, main', endpoints: ['/api/staff/director-today'], expectText: false},
  {role: 'parent', path: '/family', label: 'family day view', selector: '.family-heading', endpoints: ['/api/family?link', '/api/family/'], expectText: false},
], async () => {
  const writer = await session('teacher', '/teacher');
  let timetable = (await api(writer.page, '/api/teacher/timetable?' + new URLSearchParams({workspaceId}))).body;
  if (!(timetable.periods ?? []).some(period => period.date <= timetable.today)) {
    // The QA timetable can be empty: the owner schedules one Mathematics period for Priya Sharma on a recent school day.
    const owner = await session('owner', '/workspace');
    await api(owner.page, '/api/workspace', 'POST', {action: 'select', slug: 'qa-test-school'});
    for (let back = 0; back < 7; back++) {
      const day = new Date(Date.parse(timetable.today + 'T00:00:00Z') - back * 86400000).toISOString().slice(0, 10);
      const created = await api(owner.page, '/api/workspace/timetable', 'POST', {workspaceId, operation: 'save', periodId: null, revision: 0,
        details: {classId: 'qa-6a', teacherId: 'qa-teacher', subject: 'Mathematics', room: 'QA live sync', date: day, startsAt: '07:00', endsAt: '07:40'}});
      if (created.status === 200 || created.status === 201) break;
    }
    timetable = (await api(writer.page, '/api/teacher/timetable?' + new URLSearchParams({workspaceId, date: timetable.today}))).body;
  }
  const periods = (timetable.periods ?? []).filter(period => period.date <= timetable.today).sort((a, b) => b.date.localeCompare(a.date));
  for (const period of periods) {
    const current = await api(writer.page, '/api/teacher/attendance?' + new URLSearchParams({workspaceId, periodId: period.id}));
    if (current.status !== 200 || current.body.status === 'finalized') continue;
    const register = current.body;
    const marks = new Map((register.entries ?? []).map(entry => [entry.studentId, entry.status]));
    // Toggle the first student between Present and Late; keep everyone else as saved (a draft, never finalized).
    const entries = (register.students ?? []).map((student, index) => ({studentId: student.id,
      status: index === 0 ? (marks.get(student.id) === 'Present' ? 'Late' : 'Present') : (marks.get(student.id) ?? 'Unmarked')}));
    if (!entries.length) continue;
    const saved = await api(writer.page, '/api/teacher/attendance', 'POST', {workspaceId, periodId: period.id, periodRevision: period.revision, revision: register.revision ?? 0, status: 'draft', entries});
    if (saved.status === 200) return `draft register for ${period.className ?? period.classId} ${period.date} ${period.startsAt}`;
  }
  throw new Error('no open register to mark');
});

await scenario('profile', [
  {role: 'finance', path: '/staff', label: 'finance staff shell (school name)', selector: 'body', endpoints: ['/staff'], contains: ' (live)'},
  {role: 'teacher', path: '/teacher', label: 'teacher shell (school name)', selector: 'body', endpoints: ['/teacher'], contains: ' (live)'},
], async () => {
  const writer = await session('owner', '/workspace');
  // The QA owner may own several schools: select the QA school the way the school switcher does.
  await api(writer.page, '/api/workspace', 'POST', {action: 'select', slug: 'qa-test-school'});
  const current = (await api(writer.page, '/api/workspace')).body.workspace;
  const state = {...current.configuration, school: {...current.configuration.school, name: current.configuration.school.name + ' (live)'}};
  const saved = await api(writer.page, '/api/workspace', 'PATCH', {workspaceId: current.id, state, revision: current.revision});
  if (saved.status !== 200) throw new Error('profile ' + saved.status + ' ' + (saved.body.error ?? ''));
  sessions.get('owner').restore = {workspaceId: current.id, configuration: current.configuration, revision: saved.body.revision};
  return 'school name + " (live)"';
});
// Put the school name back.
const restore = sessions.get('owner')?.restore;
if (restore) {
  const back = await api(sessions.get('owner').page, '/api/workspace', 'PATCH', {workspaceId: restore.workspaceId, state: restore.configuration, revision: restore.revision});
  console.log(back.status === 200 ? 'restored school name' : 'COULD NOT RESTORE school name: ' + back.status + ' ' + (back.body.error ?? ''));
}

// Tenant isolation: a member of this school must not read another school's feed.
const rival = process.env.QA_RIVAL_WORKSPACE_ID || 'be7a70fa-d60d-4ad4-a619-553c389240f2';
const foreign = await api(finance.page, '/api/workspace/changes?' + new URLSearchParams({workspace: rival, since: '0'}));
const own = await api(finance.page, '/api/workspace/changes?' + new URLSearchParams({workspace: workspaceId, since: '0'}));
const isolation = foreign.status === 403 && own.status === 200;
results.push({scenario: 'isolation', ok: isolation, foreign: foreign.status, own: own.status});
console.log(`${isolation ? 'PASS' : 'FAIL'} isolation    another school's feed -> ${foreign.status}, own feed -> ${own.status}`);

await browser.close();
const failed = results.filter(result => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} live sync checks passed`);
process.exitCode = failed.length ? 1 : 0;
