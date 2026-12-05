// End-to-end check of the platform admin console against a running production build.
//   BASE_URL=http://127.0.0.1:3012 node scripts/qa/admin-check.mjs
// Signs in as the seeded admin (scripts/seed/seed-platform-admin.mjs), visits every console page at
// 1440 and 390 in light and dark, exercises the key flows, and proves a non-admin school owner is
// redirected from every /admin page and refused by every /api/admin endpoint.
// Screenshots: test-results/admin/. Exits non-zero on any failure.
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {qaPassword} from './live-session.mjs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3012';
const adminEmail = process.env.ADMIN_SEED_EMAIL || 'admin@qa.academyos.test';
const ownerEmail = 'owner@qa.academyos.test';
const out = 'test-results/admin';
mkdirSync(out, {recursive: true});
const stamp = Date.now().toString(36);
const failures = [];
const fail = message => { failures.push(message); console.log('  FAIL ' + message); };
const ok = message => console.log('  ok   ' + message);
const step = async (name, task) => { try { await task(); ok(name); } catch (error) { fail(name + ': ' + String(error.message || error).split('\n')[0]); } };

const browser = await chromium.launch({channel: 'msedge'});

// Signs in through the same endpoint as the login form, then follows /dashboard. When the account
// can open several workspaces the picker appears; choose `pick` (QA Test School by default).
async function signIn(page, email, {pick = 'QA Test School'} = {}) {
  const blank = base + '/__qa-sign-in';
  await page.route(blank, route => route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>qa</title>'}));
  await page.goto(blank, {waitUntil: 'load', timeout: 30000});
  await page.unroute(blank);
  const result = await page.evaluate(async ({email, password}) => {
    const response = await fetch('/api/account/entry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: 'sign-in', email, password})});
    return response.status;
  }, {email, password: qaPassword});
  if (result !== 200) throw new Error(`sign-in ${email} -> ${result}`);
  await page.goto(base + '/dashboard', {waitUntil: 'load', timeout: 120000}).catch(() => {});
  const picker = page.getByRole('button', {name: new RegExp(pick)});
  const left = page.waitForURL(url => !url.pathname.startsWith('/dashboard'), {timeout: 60000}).then(() => 'left', () => null);
  const choose = picker.first().waitFor({timeout: 60000}).then(() => 'picker', () => null);
  if (await Promise.race([left, choose]) === 'picker' && new URL(page.url()).pathname.startsWith('/dashboard')) {
    await picker.first().click();
    await page.waitForURL(url => !url.pathname.startsWith('/dashboard'), {timeout: 60000});
  }
  await page.waitForLoadState('load');
  return new URL(page.url()).pathname;
}

async function session(email, {width = 1440, height = 900, theme = 'light'} = {}) {
  const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push('pageerror: ' + error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push('console: ' + message.text().slice(0, 200)); });
  page.on('response', response => { if (response.status() >= 500) problems.push(`${response.status()} ${new URL(response.url()).pathname}`); });
  const landed = email ? await signIn(page, email) : null;
  return {context, page, problems, landed};
}

async function api(page, path, init) {
  return page.evaluate(async ({path, init}) => {
    const response = await fetch(path, init);
    return {status: response.status, body: await response.json().catch(() => null)};
  }, {path, init});
}
const action = (page, name, args) => api(page, '/api/admin/actions', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: name, args})});

async function visit(page, path) {
  let response;
  // A client-side refresh from the previous page can abort a navigation; retry once.
  try { response = await page.goto(base + path, {waitUntil: 'load', timeout: 120000}); }
  catch (error) { if (!/ERR_ABORTED/.test(String(error))) throw error; await page.waitForTimeout(500); response = await page.goto(base + path, {waitUntil: 'load', timeout: 120000}); }
  await page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => {});
  return response;
}

async function overflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const scroller = document.querySelector('.app-content-scroll');
    const wide = [doc.scrollWidth - doc.clientWidth, scroller ? scroller.scrollWidth - scroller.clientWidth : 0];
    return Math.max(...wide);
  });
}

async function toast(page, text) {
  await page.locator('.app-toast').filter({hasText: text}).first().waitFor({timeout: 45000});
}

// --- Admin session -------------------------------------------------------------------------------
console.log('Admin console');
const admin = await session(adminEmail);
if (admin.landed !== '/admin') fail(`admin landed on ${admin.landed}, expected /admin`); else ok('admin sign-in routes to /admin');
const {page} = admin;
const tenants = (await api(page, '/api/admin/tenants')).body?.tenants ?? [];
const qa = tenants.find(row => row.slug === 'qa-test-school');
const demo = tenants.find(row => row.slug === 'riverdale-vidyalaya') ?? tenants.find(row => row.slug !== 'qa-test-school');
if (!qa || !demo) throw new Error('Seed data missing. Run scripts/seed/seed-platform-admin.mjs first.');

// Flows ------------------------------------------------------------------------------------------
let planId = '', invoiceId = '', announcementTitle = 'QA notice ' + stamp, inviteEmail = 'qa-invite@qa.academyos.test';
await step('create plan', async () => {
  await visit(page, '/admin/plans');
  await page.getByRole('button', {name: 'New plan'}).click();
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('Name').fill('QA Plan ' + stamp);
  await sheet.getByLabel('Code').fill('qa-' + stamp);
  await sheet.getByLabel('Monthly price (INR)').fill('7999');
  await sheet.getByLabel('Yearly price (INR)').fill('79990');
  await sheet.getByLabel('Students').fill('500');
  await sheet.getByRole('button', {name: 'Create plan'}).click();
  await toast(page, 'Plan created');
  await page.getByRole('heading', {name: 'QA Plan ' + stamp}).waitFor({timeout: 20000});
  const plans = await page.evaluate(() => [...document.querySelectorAll('.adm-plan h2')].map(h => h.textContent));
  if (!plans.includes('QA Plan ' + stamp)) throw new Error('plan card missing');
});
await step('assign subscription', async () => {
  await visit(page, '/admin/subscriptions');
  await page.getByPlaceholder('Search schools').fill(demo.schoolName.split(' ')[0]);
  const row = page.locator('tr', {hasText: demo.schoolName}).first();
  await row.getByRole('button', {name: /Edit|Assign plan/}).click();
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('Plan', {exact: true}).selectOption({label: 'QA Plan ' + stamp});
  await sheet.getByLabel('Status').selectOption('active');
  await sheet.getByRole('button', {name: 'Save subscription'}).click();
  await toast(page, 'Subscription saved');
  await page.locator('tr', {hasText: demo.schoolName}).filter({hasText: 'QA Plan ' + stamp}).first().waitFor({timeout: 20000});
  planId = (await api(page, '/api/admin/tenants')).body.tenants.find(row => row.id === demo.id)?.planId ?? '';
});
await step('draft, issue and mark invoice paid', async () => {
  await visit(page, '/admin/invoices?new=1');
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('School').selectOption(demo.id);
  await sheet.getByRole('button', {name: 'Create draft'}).click();
  await page.waitForURL(/\/admin\/invoices\/[0-9a-f-]{36}$/, {timeout: 30000});
  invoiceId = page.url().split('/').pop();
  await page.getByRole('button', {name: 'Issue invoice'}).click();
  await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Issue invoice'}).click();
  await toast(page, 'Invoice issued');
  await page.getByRole('button', {name: 'Record payment'}).click();
  const pay = page.locator('dialog.adm-sheet[open]');
  await pay.getByLabel('Reference').fill('UTR' + stamp);
  await pay.getByRole('button', {name: 'Record payment'}).click();
  await toast(page, 'Payment recorded');
  await page.locator('.adm-entity-title .adm-badge', {hasText: 'Paid'}).waitFor({timeout: 20000});
  const print = await page.request.get(base + '/api/admin/invoices/' + invoiceId + '/print');
  if (print.status() !== 200 || !(await print.text()).includes('Tax invoice')) throw new Error('printable invoice ' + print.status());
});

const owner = await session(ownerEmail);
if (!owner.landed?.startsWith('/workspace')) fail(`owner landed on ${owner.landed}`);
await step('suspend school and owner sees suspended screen', async () => {
  await visit(page, '/admin/tenants/' + qa.id);
  await page.locator('.adm-menu > button').click();
  await page.getByRole('menuitem', {name: 'Suspend school'}).click();
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('Reason').fill('QA check ' + stamp + ': confirming the suspended screen.');
  await sheet.getByRole('button', {name: 'Suspend school'}).click();
  await toast(page, 'School suspended');
  await visit(owner.page, '/workspace');
  await owner.page.locator('[data-workspace-suspended]').waitFor({timeout: 30000});
  await owner.page.screenshot({path: `${out}/school-suspended-owner.png`});
  // An unchanged save from the owner must be refused server-side while suspended.
  const current = await api(owner.page, '/api/workspace');
  const workspace = current.body?.workspace;
  if (!workspace) throw new Error('owner could not read the workspace: ' + current.status);
  const blocked = await api(owner.page, '/api/workspace', {method: 'PATCH', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({workspaceId: workspace.id, revision: workspace.revision, state: workspace.configuration})});
  if (blocked.status !== 403 || blocked.body?.code !== 'WORKSPACE_SUSPENDED') throw new Error(`suspended save -> ${blocked.status} ${blocked.body?.code ?? blocked.body?.error}`);
});
await step('reactivate school and owner regains access', async () => {
  await visit(page, '/admin/tenants/' + qa.id);
  await page.locator('.adm-callout').getByRole('button', {name: 'Reactivate'}).click();
  await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Reactivate'}).click();
  await toast(page, 'School reactivated');
  await visit(owner.page, '/workspace');
  await owner.page.locator('.app-shell').first().waitFor({timeout: 60000});
  if (await owner.page.locator('[data-workspace-suspended]').count()) throw new Error('still suspended');
});
await step('announcement appears in the school shell', async () => {
  await visit(page, '/admin/announcements?new=1');
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('Title').fill(announcementTitle);
  await sheet.getByLabel('Message').fill('Automated console check. This notice is removed when the check finishes.');
  await sheet.getByLabel('Severity').selectOption('warning');
  await sheet.getByLabel('Audience').selectOption('tenants');
  await sheet.getByLabel(qa.schoolName, {exact: true}).check();
  await sheet.getByRole('button', {name: 'Publish'}).click();
  await toast(page, 'Announcement published');
  await visit(owner.page, '/workspace');
  await owner.page.locator('.aos-banner', {hasText: announcementTitle}).waitFor({timeout: 30000});
  await owner.page.screenshot({path: `${out}/school-announcement-owner.png`});
});
await step('invite admin', async () => {
  await visit(page, '/admin/team?new=1');
  const sheet = page.locator('dialog.adm-sheet[open]');
  await sheet.getByLabel('Work email').fill(inviteEmail);
  await sheet.getByLabel('Role').selectOption('support');
  await sheet.getByRole('button', {name: 'Send invite'}).click();
  await toast(page, 'Invite created');
  await page.locator('.adm-team li', {hasText: inviteEmail}).waitFor({timeout: 20000});
});
await step('disable and re-enable a login', async () => {
  const target = demo.ownerEmail;
  await visit(page, '/admin/users?q=' + encodeURIComponent(target));
  const row = page.locator('tr', {hasText: target}).first();
  await row.getByRole('button', {name: 'Disable'}).click();
  await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Disable login'}).click();
  await toast(page, 'Login disabled');
  await page.locator('tr', {hasText: target}).getByText('Disabled').waitFor({timeout: 45000});
  await page.locator('tr', {hasText: target}).getByRole('button', {name: 'Enable'}).click();
  await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Enable login'}).click();
  await toast(page, 'Login enabled');
});
await step('command palette finds a school', async () => {
  await visit(page, '/admin');
  await page.keyboard.press('Control+K');
  const palette = page.locator('dialog.adm-palette[open]');
  await palette.waitFor({timeout: 10000});
  await palette.locator('input').fill('QA Test');
  await palette.getByRole('option', {name: /QA Test School/}).first().waitFor({timeout: 15000});
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/admin\/tenants\/[0-9a-f-]{36}/, {timeout: 20000});
});
await step('tenant export is JSON and audited', async () => {
  const response = await page.request.get(base + '/api/admin/tenants/' + qa.id + '/export');
  const data = await response.json();
  if (response.status() !== 200 || data.workspace?.slug !== 'qa-test-school') throw new Error('export ' + response.status());
});
await step('audit log records the actions', async () => {
  await visit(page, '/admin/audit');
  const text = await page.locator('.adm-audit').innerText();
  for (const label of ['Created plan', 'Updated subscription', 'Issued invoice', 'Recorded payment', 'Suspended school', 'Reactivated school', 'Published announcement', 'Invited admin', 'Disabled login', 'Exported school data'])
    if (!text.includes(label)) throw new Error('missing ' + label);
});

// Clean up shared QA state (each cleanup is itself audited).
await step('clean up', async () => {
  // Never leave the demo owner locked out, even if the disable step failed midway.
  const found = (await api(page, '/api/admin/users?q=' + encodeURIComponent(demo.ownerEmail))).body?.users?.find(user => user.email === demo.ownerEmail);
  if (found?.banned) await action(page, 'user.enable', {user_id: found.userId});
  if (planId) {
    // Put the demo school back on the plan and status it had before the check.
    const restore = demo.planId ?? (await api(page, '/api/admin/tenants')).body.tenants.find(row => row.planCode === 'growth')?.planId;
    if (restore) await action(page, 'subscription.upsert', {workspace_id: demo.id, plan_id: restore, status: demo.status === 'none' ? 'trialing' : demo.status});
    const removed = await action(page, 'plan.delete', {id: planId});
    if (removed.status !== 200) throw new Error('plan delete ' + removed.status + ' ' + removed.body?.error);
  }
  await visit(page, '/admin/announcements');
  const card = page.locator('.adm-announcements li', {hasText: announcementTitle});
  if (await card.count()) {
    await card.getByRole('button', {name: 'Edit'}).click();
    await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Delete'}).click();
    await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Delete'}).click();
    await toast(page, 'Announcement deleted');
  }
  await visit(page, '/admin/team');
  const invited = page.locator('.adm-team li', {hasText: inviteEmail});
  if (await invited.count()) {
    await invited.getByRole('button', {name: 'Cancel invite'}).click();
    await page.locator('dialog.adm-sheet[open]').getByRole('button', {name: 'Cancel invite'}).click();
    await toast(page, 'Access revoked');
  }
});
if (admin.problems.length) fail('admin flow errors: ' + [...new Set(admin.problems)].slice(0, 6).join(' | '));
await owner.context.close();
await admin.context.close();

// --- Every page, two widths, two themes -------------------------------------------------------
console.log('Page sweep');
const probe = await session(adminEmail);
const firstInvoice = (await (async () => { await visit(probe.page, '/admin/invoices'); return probe.page.locator('a.adm-row-link').first().getAttribute('href'); })()) ?? '';
const firstTicket = await (async () => {
  const created = await action(probe.page, 'ticket.create', {workspace_id: qa.id, subject: 'Teacher cannot see timetable', body: 'Reported by the school office during onboarding.', priority: 'high'});
  return created.body?.result?.id ? '/admin/support/' + created.body.result.id : '';
})();
await probe.context.close();
const pages = [
  ['overview', '/admin'], ['tenants', '/admin/tenants'], ['tenant', '/admin/tenants/' + qa.id], ['tenant-people', '/admin/tenants/' + qa.id + '?tab=people'],
  ['tenant-billing', '/admin/tenants/' + qa.id + '?tab=billing'], ['tenant-features', '/admin/tenants/' + qa.id + '?tab=features'],
  ['tenant-notes', '/admin/tenants/' + qa.id + '?tab=notes'], ['tenant-activity', '/admin/tenants/' + qa.id + '?tab=activity'],
  ['plans', '/admin/plans'], ['subscriptions', '/admin/subscriptions'], ['invoices', '/admin/invoices'], ['invoice', firstInvoice],
  ['flags', '/admin/flags'], ['announcements', '/admin/announcements'], ['users', '/admin/users'], ['team', '/admin/team'],
  ['support', '/admin/support'], ['ticket', firstTicket], ['audit', '/admin/audit'], ['system', '/admin/system'],
].filter(([, path]) => path);
for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['light', 'dark']) {
  let run = await session(adminEmail, {width, height, theme});
  for (const [name, path] of pages) {
    run.problems.length = 0;
    let response;
    try { response = await visit(run.page, path); }
    catch (error) {
      // A crashed renderer (memory pressure on this shared machine) is not an app failure: start over once.
      if (!/crash|closed/i.test(String(error))) throw error;
      console.log(`  (renderer crashed on ${name}; retrying in a fresh context)`);
      await run.context.close().catch(() => {});
      run = await session(adminEmail, {width, height, theme});
      response = await visit(run.page, path);
    }
    const status = response?.status() ?? 0;
    const url = new URL(run.page.url()).pathname;
    const wide = await overflow(run.page);
    await run.page.screenshot({path: `${out}/${name}-${width}-${theme}.png`});
    const issues = [];
    if (status >= 400) issues.push('status ' + status);
    if (!url.startsWith('/admin')) issues.push('redirected to ' + url);
    if (wide > 1) issues.push(`horizontal overflow ${wide}px`);
    if (run.problems.length) issues.push(...new Set(run.problems));
    if (issues.length) fail(`${name} ${width} ${theme}: ${issues.join('; ')}`);
  }
  if (width === 1440 && theme === 'light') {
    await visit(run.page, '/admin/plans');
    await run.page.getByRole('button', {name: 'New plan'}).click();
    await run.page.waitForTimeout(400);
    await run.page.screenshot({path: `${out}/sheet-plan-${width}-${theme}.png`});
  }
  if (width === 390) {
    await visit(run.page, '/admin/tenants/' + qa.id);
    await run.page.locator('.adm-menu > button').click();
    await run.page.screenshot({path: `${out}/menu-actions-${width}-${theme}.png`});
  }
  await run.context.close();
  ok(`swept ${pages.length} pages at ${width} ${theme}`);
}

// --- Non-admins are refused ------------------------------------------------------------------
console.log('Access control');
const outsider = await session(ownerEmail);
for (const [name, path] of pages) {
  await visit(outsider.page, path);
  const url = new URL(outsider.page.url()).pathname;
  if (url.startsWith('/admin')) fail(`owner reached ${name} (${path})`);
}
ok('owner redirected away from every /admin page');
const endpoints = [
  ['GET', '/api/admin/tenants'], ['GET', '/api/admin/overview'], ['GET', '/api/admin/search?q=qa'], ['GET', '/api/admin/users?q=qa'],
  ['GET', '/api/admin/audit'], ['GET', `/api/admin/tenants/${qa.id}/export`], ['GET', `${firstInvoice.replace('/admin/', '/api/admin/')}/print`],
  ['POST', '/api/admin/actions'],
];
for (const [method, path] of endpoints) {
  const result = await api(outsider.page, path, method === 'POST'
    ? {method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: 'tenant.suspend', args: {workspace_id: qa.id, reason: 'not allowed'}})}
    : {method});
  if (![401, 403].includes(result.status)) fail(`owner ${method} ${path} -> ${result.status}`);
}
ok('owner refused by every /api/admin endpoint');
await outsider.context.close();

const anonymous = await session(null);
await visit(anonymous.page, '/admin');
if (!new URL(anonymous.page.url()).pathname.startsWith('/login')) fail('signed-out visitor not sent to /login');
const anon = await api(anonymous.page, '/api/admin/tenants');
if (anon.status !== 401) fail('signed-out /api/admin/tenants -> ' + anon.status);
const crossOrigin = await anonymous.page.request.post(base + '/api/admin/actions', {headers: {Origin: 'https://evil.example', 'Content-Type': 'application/json'}, data: {action: 'plan.delete', args: {}}});
if (crossOrigin.status() !== 403) fail('cross-origin mutation -> ' + crossOrigin.status());
ok('signed-out and cross-origin requests refused');
await anonymous.context.close();

await browser.close();
console.log(failures.length ? `\n${failures.length} failure(s)` : '\nAll admin checks passed');
process.exit(failures.length ? 1 : 0);
