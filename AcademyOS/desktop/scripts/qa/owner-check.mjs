// End-to-end check of the School Owner workspace (local preview mode).
// Registers a fresh school, walks every /workspace route at desktop, tablet and phone widths in light and dark,
// and exercises the main create / edit / delete flows. Fails on page errors, console errors or horizontal overflow.
// Usage: node scripts/qa/owner-check.mjs            (BASE_URL defaults to http://127.0.0.1:3000)
//        SHOTS=1 node scripts/qa/owner-check.mjs    (also saves screenshots to test-results/owner/check)
import {chromium} from 'playwright';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ownerSession} from './owner-session.mjs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const shotDir = 'test-results/owner/check';
const shots = process.env.SHOTS === '1';
if (shots) mkdirSync(shotDir, {recursive: true});
const routes = ['/workspace', '/workspace/operations', '/workspace/staff-activity', '/workspace/school', '/workspace/campuses',
  '/workspace/academics', '/workspace/people', '/workspace/people?view=students', '/workspace/departments', '/workspace/branding', '/workspace/settings'];
const failures = [];
const passes = [];
// Dev-only noise that is not caused by the page (HMR / React DevTools / Fast Refresh, aborted RSC fetches during navigation).
const ignored = [/Download the React DevTools/i, /\[HMR\]/, /\[Fast Refresh\]/i, /Failed to fetch RSC payload/i, /net::ERR_ABORTED/i, /webpack-hmr|turbopack-hmr|__nextjs/i,
  // Reported with its URL by the response listener below.
  /^Failed to load resource/,
  // Known foundation issue (src/components/ui/mac-chrome.tsx HistoryControls): the Navigation API
  // `currententrychange` listener calls setState synchronously while Next's router pushes history inside
  // useInsertionEffect. Reported to the coordinator; not caused by owner pages.
  /^useInsertionEffect must not schedule updates/];

function fail(name, message) { failures.push(`${name}: ${message}`); console.log(`  FAIL ${name}: ${message}`); }
let currentPage;
async function step(name, fn) {
  try { await fn(); passes.push(name); console.log(`  ok   ${name}`); }
  catch (error) {
    fail(name, error.message.split('\n')[0]);
    if (shots && currentPage) await currentPage.screenshot({path: join(shotDir, 'FAIL-' + name.replace(/\W+/g, '_').slice(0, 60) + '.png')}).catch(() => {});
    // Close whatever the failed step left open so later steps start from a clean window.
    for (let attempt = 0; currentPage && attempt < 3 && await currentPage.locator('dialog[open]').count().catch(() => 0); attempt++) {
      await currentPage.keyboard.press('Escape').catch(() => {});
      await currentPage.waitForTimeout(600);
    }
  }
}
function expect(condition, message) { if (!condition) throw new Error(message); }

function watch(page, label) {
  const errors = [];
  page.on('pageerror', error => errors.push(`${label} ${page.url()} :: ${error.message}`));
  page.on('response', response => {
    const url = response.url();
    if (response.status() >= 400 && url.startsWith(base) && !/hot-update|webpack-hmr|__nextjs|favicon/.test(url)) errors.push(`${label} ${page.url()} :: HTTP ${response.status()} ${url}`);
  });
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (ignored.some(pattern => pattern.test(text))) return;
    errors.push(`${label} ${page.url()} :: console :: ${text.slice(0, 300)}`);
  });
  return errors;
}

async function goto(page, route) {
  for (let attempt = 0; ; attempt++) {
    try { await page.goto(base + route, {waitUntil: 'load', timeout: 180000}); break; }
    catch (error) { if (attempt >= 2) throw error; await page.waitForTimeout(3000); }
  }
  await settle(page);
}

async function settle(page) {
  await page.locator('.app-shell .app-content').first().waitFor({timeout: 60000});
  await page.waitForFunction(() => !document.querySelector('.workspace-inline-skeleton, .academic-skeleton, .workspace-loading-pending'), null, {timeout: 60000});
  await page.waitForTimeout(250);
}

async function overflow(page) {
  return page.evaluate(() => {
    const scroller = document.querySelector('.app-content-scroll');
    const doc = document.documentElement.scrollWidth - innerWidth;
    const pane = scroller ? scroller.scrollWidth - scroller.clientWidth : 0;
    const offenders = [];
    if (pane > 1 && scroller) {
      const limit = scroller.getBoundingClientRect().right + 1;
      for (const element of scroller.querySelectorAll('*')) {
        const box = element.getBoundingClientRect();
        if (box.width && box.right > limit && !element.closest('.table-scroll, .table-wrap, [class*="table-scroll"], .people-views, .app-page-tabs, .dw-tabs')) {
          offenders.push((element.className?.baseVal ?? element.className ?? element.tagName).toString().slice(0, 60) + ` (${Math.round(box.right - limit)}px)`);
          if (offenders.length > 4) break;
        }
      }
    }
    return {doc, pane, offenders};
  });
}

async function assertNoOverflow(page, label) {
  const result = await overflow(page);
  expect(result.doc <= 1 && result.pane <= 1, `${label} overflows horizontally (document ${result.doc}px, pane ${result.pane}px) ${result.offenders.join(', ')}`);
}

async function shot(page, name) { if (shots) await page.screenshot({path: join(shotDir, name + '.png')}); }

async function setTheme(page, theme) {
  await page.evaluate(value => { localStorage.setItem('academyos.landing-theme', value); window.dispatchEvent(new Event('academyos-theme-change')); }, theme);
  await page.waitForFunction(value => document.querySelector('.app-shell')?.getAttribute('data-theme') === value, theme, {timeout: 10000}).catch(() => {});
}

const dialog = (page, name) => page.getByRole('dialog', name ? {name} : undefined).last();
async function closeDialogWith(page, how, name) {
  const box = dialog(page, name);
  await box.waitFor({timeout: 15000});
  await page.waitForTimeout(350); // let the open animation settle, as a person would
  if (how === 'escape') await page.keyboard.press('Escape');
  else if (how === 'button') await box.getByRole('button', {name: /^close/i}).first().click();
  else if (how === 'backdrop') await page.mouse.click(5, await page.evaluate(() => innerHeight) - 5);
  await box.waitFor({state: 'detached', timeout: 15000});
}

function tempFile(name, contents) {
  const path = join(tmpdir(), `owner-check-${Date.now()}-${name}`);
  writeFileSync(path, contents);
  return path;
}
// Smallest valid PNG (1x1 transparent pixel).
const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ------------------------------------------------------------------------------------------------ */

async function routeWalk(page, label, themes = ['light', 'dark']) {
  for (const theme of themes) {
    await setTheme(page, theme);
    for (const route of routes) {
      await step(`${label} ${theme} ${route}`, async () => {
        await goto(page, route);
        const heading = page.locator('.app-content h1').first();
        await heading.waitFor({timeout: 30000});
        expect((await heading.innerText()).trim().length > 0, 'missing page heading');
        await assertNoOverflow(page, route);
        await shot(page, `${label}-${theme}-${route.replace(/\W+/g, '_')}`);
      });
    }
  }
  await setTheme(page, 'light');
}

async function shellChecks(page) {
  await goto(page, '/workspace');
  await step('search opens with Ctrl+K and finds a page', async () => {
    await page.locator('.app-content').click({position: {x: 5, y: 5}});
    await page.keyboard.press('Control+k');
    let box = dialog(page, 'Search school workspace');
    if (!await box.isVisible().catch(() => false)) {
      await page.getByRole('button', {name: 'Search school workspace'}).click();
      box = dialog(page, 'Search school workspace');
      throw new Error('Ctrl+K did not open search (button did)');
    }
    await box.getByRole('searchbox').fill('academic');
    await box.getByRole('link', {name: /Academic year/}).first().waitFor({timeout: 5000});
    await page.keyboard.press('Escape');
    await box.waitFor({state: 'detached', timeout: 10000});
  });
  await step('search result navigates', async () => {
    await page.getByRole('button', {name: 'Search school workspace'}).click();
    const box = dialog(page, 'Search school workspace');
    await box.getByRole('searchbox').fill('people');
    await box.getByRole('link', {name: /People & invitations/}).first().click();
    await page.waitForURL(/\/workspace\/people/);
    await settle(page);
  });
  await step('search empty state', async () => {
    await page.getByRole('button', {name: 'Search school workspace'}).click();
    const box = dialog(page, 'Search school workspace');
    await box.getByRole('searchbox').fill('zzzz-no-match');
    await box.getByText(/No matches/).waitFor({timeout: 5000});
    await closeDialogWith(page, 'button', 'Search school workspace');
  });
  await step('notifications popup opens and closes', async () => {
    await page.getByRole('button', {name: 'Workspace activity'}).click();
    const box = page.locator('#workspace-activity-popup');
    await box.waitFor({timeout: 10000});
    await shot(page, 'notifications');
    await page.keyboard.press('Escape');
    await box.waitFor({state: 'detached', timeout: 10000});
    expect(!await page.locator('.app-top-actions .app-icon-button i').count(), 'unread dot remains after viewing activity');
  });
  await step('help sheet closes via close button and backdrop', async () => {
    await page.getByRole('button', {name: 'Workspace help'}).first().click();
    await closeDialogWith(page, 'button', 'Workspace help');
    await page.getByRole('button', {name: 'Workspace help'}).first().click();
    await closeDialogWith(page, 'backdrop', 'Workspace help');
  });
  await step('account sheet opens and closes', async () => {
    await page.getByRole('button', {name: 'Open owner profile'}).click();
    const box = dialog(page, 'Your account');
    await box.waitFor();
    await shot(page, 'account');
    await closeDialogWith(page, 'escape', 'Your account');
  });
  await step('school switcher opens and links work', async () => {
    await page.locator('.app-sidebar .mac-account').click();
    const box = dialog(page, 'School workspace');
    await box.getByRole('link', {name: /Campus directory/}).click();
    await page.waitForURL(/\/workspace\/campuses/);
    await settle(page);
  });
  await step('appearance switch toggles dark and light', async () => {
    const shell = page.locator('.app-shell');
    const before = await shell.getAttribute('data-theme');
    await page.locator('.mac-appearance').click();
    await page.waitForFunction(value => document.querySelector('.app-shell')?.getAttribute('data-theme') !== value, before);
    await page.locator('.mac-appearance').click();
    await page.waitForFunction(value => document.querySelector('.app-shell')?.getAttribute('data-theme') === value, before);
  });
  await step('yellow traffic light collapses and restores the sidebar', async () => {
    const shell = page.locator('.app-shell');
    await page.locator('.app-sidebar .mac-light--minimize').click();
    await page.waitForFunction(() => document.querySelector('.app-shell')?.getAttribute('data-sidebar-collapsed') === 'true');
    expect(!await page.locator('.app-sidebar').isVisible(), 'sidebar still visible when collapsed');
    await assertNoOverflow(page, 'collapsed sidebar');
    await page.locator('.app-topbar .app-nav-toggle').click();
    await page.waitForFunction(() => document.querySelector('.app-shell')?.getAttribute('data-sidebar-collapsed') === 'false');
    expect(await shell.locator('.app-sidebar').isVisible(), 'sidebar hidden after restore');
  });
  await step('sidebar groups collapse and expand', async () => {
    const group = page.locator('.app-sidebar-group').filter({hasText: 'Settings'});
    await group.click();
    expect(await group.getAttribute('aria-expanded') === 'false', 'group did not collapse');
    await group.click();
    expect(await group.getAttribute('aria-expanded') === 'true', 'group did not expand');
  });
  await step('toolbar back and forward buttons', async () => {
    await goto(page, '/workspace/school');
    await page.locator('.app-sidebar').getByRole('link', {name: 'Academic year'}).click();
    await page.waitForURL(/\/workspace\/academics/);
    await page.getByRole('button', {name: /^back$/i}).click();
    await page.waitForURL(/\/workspace\/school/);
    await page.getByRole('button', {name: /^forward$/i}).click();
    await page.waitForURL(/\/workspace\/academics/);
  });
  await step('overview segmented tabs navigate (including arrow keys)', async () => {
    await goto(page, '/workspace');
    await page.getByRole('tab', {name: 'Administration'}).click();
    await page.waitForURL(/\/workspace\/operations/);
    await page.getByRole('tab', {name: 'Staff activity'}).click();
    await page.waitForURL(/\/workspace\/staff-activity/);
    await page.getByRole('tab', {name: 'Staff activity'}).focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/workspace\/operations/);
  });
  await step('every sidebar link opens its page', async () => {
    const links = await page.locator('.app-sidebar .app-sidebar-links a').evaluateAll(items => items.map(item => item.getAttribute('href')));
    for (const href of links) {
      await page.locator(`.app-sidebar .app-sidebar-links a[href="${href}"]`).click();
      await page.waitForURL(url => new URL(url).pathname === href, {timeout: 60000});
      await settle(page);
      expect(await page.locator(`.app-sidebar-links a[href="${href}"]`).getAttribute("aria-current") === "page", `${href} not marked current`);
    }
  });
  await step('summary quick actions and empty-state links', async () => {
    await goto(page, '/workspace');
    await page.getByRole('link', {name: 'School profile'}).last().click();
    await page.waitForURL(/\/workspace\/school/);
    await goto(page, '/workspace');
    await page.getByRole('link', {name: /Add students/}).click();
    await page.waitForURL(/\/workspace\/people/);
  });
}

async function invitesAndImports(page) {
  await goto(page, '/workspace/people');
  await step('invite a teammate from the toolbar (+)', async () => {
    await page.getByRole('button', {name: 'Invite a teammate'}).first().click();
    const box = dialog(page, 'Invite a teammate');
    await box.getByLabel('Teammate name').fill('Meera Shah');
    await box.getByLabel('Teammate email').fill('meera.shah@example.com');
    await shot(page, 'invite');
    await box.getByRole('button', {name: /Prepare invitation/}).click();
    await box.waitFor({state: 'detached'});
    await page.getByRole('button', {name: /Pending invitations/}).click();
    await page.getByText('Meera Shah').first().waitFor();
  });
  await step('invite validation rejects duplicate active email', async () => {
    await page.getByRole('button', {name: 'Invite a teammate'}).first().click();
    const box = dialog(page, 'Invite a teammate');
    const owner = await page.evaluate(() => JSON.parse(sessionStorage.getItem('academyos.demo-session.v1') || localStorage.getItem('academyos.demo-session.v1') || '{}').email);
    await box.getByLabel('Teammate name').fill('Owner Again');
    await box.getByLabel('Teammate email').fill(owner || 'x@example.com');
    await box.getByRole('button', {name: /Prepare invitation/}).click();
    if (owner) await box.getByRole('alert').waitFor({timeout: 5000});
    await closeDialogWith(page, 'escape', 'Invite a teammate');
  });
  await step('import staff CSV (review then import)', async () => {
    await page.getByRole('button', {name: /Your team/}).click();
    await page.getByRole('button', {name: 'Import CSV'}).click();
    const box = dialog(page, /Bring your team together/);
    await box.getByLabel('CSV contents').fill('name,email,role\nRavi Kumar,ravi.kumar@example.com,Teacher\nAsha Rao,asha.rao@example.com,Teacher');
    await box.getByRole('button', {name: /Review rows/}).click();
    await box.getByText(/2 valid rows/).waitFor();
    await shot(page, 'import-staff');
    await box.getByRole('button', {name: /Import 2 records/}).click();
    await box.waitFor({state: 'detached'});
  });
  await step('import students CSV (file upload)', async () => {
    await page.getByRole('button', {name: /Students/}).click();
    await page.getByRole('button', {name: 'Import CSV'}).click();
    const box = dialog(page, /Bring your students together/);
    const csv = tempFile('students.csv', 'name,admissionNo,grade\nDiya Rao,GF-003,Grade 3\nArjun Iyer,GF-004,Grade 3\nKabir Shah,GF-005,Grade 4');
    await box.getByLabel('Upload CSV').setInputFiles(csv);
    await box.getByRole('button', {name: /Review rows/}).click();
    await box.getByText(/3 valid rows/).waitFor();
    await box.getByRole('button', {name: /Import 3 records/}).click();
    await box.waitFor({state: 'detached'});
    await page.getByText('Diya Rao').first().waitFor();
  });
  await step('import flags invalid rows', async () => {
    await page.getByRole('button', {name: 'Import CSV'}).click();
    const box = dialog(page, /Bring your students together/);
    await box.getByLabel('CSV contents').fill('name,admissionNo,grade\n,GF-003,');
    await box.getByRole('button', {name: /Review rows/}).click();
    await box.getByText(/need attention/).waitFor();
    expect(await box.getByRole('button', {name: /Import/}).isDisabled(), 'import enabled with invalid rows');
    await closeDialogWith(page, 'escape');
  });
  await step('people search, status filter and empty state', async () => {
    await page.getByRole('button', {name: /Your team/}).click();
    await page.getByLabel('Search people').fill('ravi');
    await page.getByText('Ravi Kumar').first().waitFor();
    await page.getByLabel('Search people').fill('nobody-here');
    await page.getByText('No matching people').waitFor();
    await page.getByRole('button', {name: 'Clear filters'}).click();
    await page.getByLabel('Filter team status').selectOption('Invited');
    await page.getByLabel('Filter team status').selectOption('All');
  });
  await step('assign a department from the roster', async () => {
    const select = page.getByLabel(/Department for Ravi Kumar/);
    const value = await select.locator('option').nth(1).getAttribute('value');
    await select.selectOption(value);
    await page.waitForTimeout(400);
  });
  await step('resend and revoke a pending invitation', async () => {
    await page.getByRole('button', {name: /Pending invitations/}).click();
    const row = page.locator('tr', {hasText: 'Meera Shah'});
    const resend = row.getByRole('button', {name: /Resend/i});
    if (await resend.count()) {
      await resend.first().click();
      const box = page.getByRole('dialog');
      if (await box.count()) await closeDialogWith(page, 'escape');
    }
    await row.getByRole('button', {name: /Revoke/i}).first().click();
    await page.waitForTimeout(400);
  });
  await step('profile sheet for a teammate (connected workspaces only)', async () => {
    await page.getByRole('button', {name: /Your team/}).click();
    // Directory profiles come from the school directory service; the local preview renders plain rows.
    if (!await page.locator('button.roster-person').count()) return;
    await page.locator('button.roster-person').first().click();
    const box = page.getByRole('dialog').last();
    await box.waitFor();
    await closeDialogWith(page, 'escape');
  });
  await step('complete people setup', async () => {
    await page.getByRole('button', {name: /Complete people setup|Confirm people reviewed/}).click();
  });
}

async function classes(page) {
  await goto(page, '/workspace/people');
  await step('create a class with students', async () => {
    await page.getByRole('button', {name: 'New class'}).click();
    const box = dialog(page, 'Create a class');
    await box.getByLabel('Section').fill('A');
    await box.getByLabel('Seat capacity').fill('30');
    const student = box.locator('.wc-student').first();
    if (await student.count()) await student.click();
    await shot(page, 'class-editor');
    await box.getByRole('button', {name: /Create class/}).click();
    await box.waitFor({state: 'detached'});
    await page.locator('.wc-card').first().waitFor();
  });
  await step('edit the class', async () => {
    await page.getByRole('button', {name: 'Edit class'}).first().click();
    const box = page.getByRole('dialog').last();
    await box.getByLabel('Room (optional)').fill('Room 12');
    await box.getByRole('button', {name: /Save changes/}).click();
    await box.waitFor({state: 'detached'});
    await page.getByText('Room 12').first().waitFor();
  });
  await step('class search result deep link', async () => {
    await page.getByRole('button', {name: 'Search school workspace'}).click();
    const box = dialog(page, 'Search school workspace');
    await box.getByRole('searchbox').fill('Grade');
    await box.locator('.search-results a[href*="class="]').first().click();
    await page.waitForURL(/class=/, {timeout: 60000});
    await settle(page);
    await page.getByRole('button', {name: 'Show all classes'}).click();
  });
}

async function academics(page) {
  await goto(page, '/workspace/academics');
  await step('academic year: grades, subjects, week, holiday and save', async () => {
    await page.getByRole('button', {name: 'Grade 7'}).click();
    const subject = page.getByPlaceholder(/Add a subject/);
    await subject.fill('Art');
    await subject.press('Enter');
    await page.getByRole('button', {name: 'Sat'}).click();
    await page.getByRole('button', {name: /Add holiday/}).first().click();
    await page.getByLabel('Holiday name').fill('Diwali break');
    await page.getByLabel('Date').fill('2026-11-09');
    await page.getByRole('button', {name: 'Add holiday', exact: true}).last().click();
    await page.getByText('Diwali break').first().waitFor();
    await shot(page, 'academics-edit');
    // The step saves as you edit; the explicit save button only shows while the step is incomplete.
    const save = page.getByRole('button', {name: /Save & complete step/});
    if (await save.count()) await save.click();
    await page.waitForTimeout(600);
    await assertNoOverflow(page, 'academics after edits');
  });
}

async function campuses(page) {
  await goto(page, '/workspace/campuses');
  await step('add a campus', async () => {
    await page.getByRole('button', {name: 'Add campus'}).first().click();
    const box = dialog(page, 'Add a campus');
    await box.getByLabel('Campus name').fill('North Campus');
    await box.getByLabel('Campus code').fill('NORTH');
    await box.getByLabel('Campus city').fill('Mysuru');
    await box.getByLabel('Campus address').fill('4 Lake Road, Mysuru, Karnataka 570001, India');
    await shot(page, 'campus-editor');
    await box.getByRole('button', {name: /Save campus/}).click();
    await box.waitFor({state: 'detached', timeout: 20000});
    await page.getByRole('heading', {name: 'North Campus'}).waitFor();
  });
  await step('campus search filters tiles', async () => {
    await page.getByLabel('Search campuses').fill('north');
    await page.getByRole('heading', {name: 'North Campus'}).waitFor();
    await page.getByLabel('Search campuses').fill('');
  });
  await step('manage and remove a campus', async () => {
    await page.getByRole('button', {name: 'Edit North Campus'}).click();
    const box = dialog(page, 'Manage campus');
    await box.getByRole('button', {name: 'Remove campus'}).click();
    await box.getByRole('button', {name: 'Keep campus'}).click();
    await box.getByRole('button', {name: 'Remove campus'}).click();
    await box.getByRole('button', {name: 'Confirm removal'}).click();
    await box.waitFor({state: 'detached'});
    expect(!await page.getByRole('heading', {name: 'North Campus'}).count(), 'campus still listed');
  });
}

async function departments(page, templates) {
  await goto(page, '/workspace/departments');
  await step('add suggested departments', async () => {
    await page.getByRole('button', {name: /Add your first department|Add department/}).first().click();
    const box = dialog(page, 'Add a department');
    await box.getByRole('button', {name: /Choose suggestions/}).click();
    await box.getByLabel('Search suggested departments').fill('Library');
    await box.getByText('Library', {exact: true}).click();
    await box.getByRole('button', {name: /Add 1 selected department/}).click();
    await box.waitFor({state: 'detached'});
    await page.locator('.department-card').getByRole('link', {name: 'Library', exact: true}).waitFor();
  });
  for (const template of templates) {
    await step(`department template: ${template}`, async () => {
      await goto(page, '/workspace/departments');
      await page.getByRole('button', {name: 'Add department'}).click();
      const box = dialog(page, 'Add a department');
      const name = `${template} team`;
      await box.getByLabel('Department name').fill(name);
      await box.getByLabel('Workspace type').selectOption({label: template});
      await box.getByRole('button', {name: /Create department/}).click();
      await box.waitFor({state: 'detached'});
      await page.getByRole('link', {name: `Open ${name} department`}).click();
      await page.waitForURL(/\/workspace\/departments\/.+/);
      await settle(page);
      await page.getByRole('heading', {level: 1, name}).waitFor();
      await assertNoOverflow(page, `${template} workspace`);
      // Open each section tab, then add one record in the first module.
      const tabs = page.locator('.dw-tabs button');
      const count = await tabs.count();
      for (let index = 1; index < count; index++) await tabs.nth(index).click();
      await tabs.nth(1).click();
      await page.locator('.dw-header-actions .button.primary').click();
      const record = page.getByRole('dialog').last();
      await record.getByLabel('Title').fill(`${template} sample record`);
      for (const input of await record.locator('.dw-form-grid input').all()) {
        if (!await input.evaluate(element => element.required)) continue;
        const type = await input.getAttribute('type');
        await input.fill(type === 'number' ? '5' : type === 'date' ? '2026-12-20' : 'Sample');
      }
      await record.getByRole('button', {name: /^Save /}).click();
      await record.waitFor({state: 'detached'});
      await page.getByText(`${template} sample record`).first().waitFor();
      if (template === templates[0]) {
        await shot(page, 'department-workspace');
        await page.getByRole('button', {name: `Edit ${template} sample record`}).click();
        const edit = page.getByRole('dialog').last();
        await edit.getByRole('button', {name: 'Delete record'}).click();
        await dialog(page, 'Delete this record?').getByRole('button', {name: 'Delete record'}).click();
        await page.getByText(`${template} sample record`).first().waitFor({state: 'detached'});
      }
    });
  }
  await step('department filter, sort and search', async () => {
    await goto(page, '/workspace/departments');
    await page.getByLabel('Sort departments').selectOption('name-desc');
    await page.getByLabel('Filter department staffing').selectOption('staffed');
    await page.getByLabel('Filter department staffing').selectOption('all');
    await page.getByLabel('Search departments').fill('zzzz');
    await page.getByText('No matching departments').waitFor();
    await page.getByLabel('Search departments').fill('');
  });
  await step('invite a teammate to a department', async () => {
    await page.locator('.department-card').getByRole('button', {name: 'Invite teammate to Library', exact: true}).click();
    const box = dialog(page, 'Invite a teammate');
    await box.getByLabel('Teammate name').fill('Lata Nair');
    await box.getByLabel('Teammate email').fill('lata.nair@example.com');
    await box.getByRole('button', {name: /Prepare invitation/}).click();
    await box.waitFor({state: 'detached'});
  });
  await step('edit and delete a department', async () => {
    await page.locator('.department-card').getByRole('button', {name: 'Edit Library', exact: true}).click();
    const box = dialog(page, 'Edit department');
    await box.getByLabel('Description').fill('Books, discovery and circulation for every reader.');
    await box.getByRole('button', {name: /Save department/}).click();
    await box.waitFor({state: 'detached'});
    await page.locator('.department-card').getByRole('button', {name: 'Edit Library', exact: true}).click();
    await dialog(page, 'Edit department').getByRole('button', {name: 'Remove department'}).click();
    const remove = dialog(page, 'Delete department');
    expect(await remove.getByRole('button', {name: /Delete department/}).isDisabled(), 'delete enabled before confirmation');
    await remove.getByLabel('Confirm department name').fill('Library');
    await remove.getByRole('button', {name: /Delete department/}).click();
    await remove.waitFor({state: 'detached'});
    expect(!await page.locator('.department-card').getByRole('link', {name: 'Library', exact: true}).count(), 'department still listed');
  });
}

async function staffTasks(page) {
  await goto(page, '/workspace/staff-activity');
  await step('assign a task to a new staff member', async () => {
    await page.getByRole('button', {name: 'Assign task'}).click();
    const box = dialog(page, 'Give the next task a home.');
    await box.getByLabel('Assign to').selectOption('__new_staff__');
    await box.getByLabel('Staff full name').fill('Nikhil Menon');
    await box.getByLabel('Staff email').fill('nikhil.menon@example.com');
    await box.getByLabel('Task title').fill('Submit the weekly attendance record');
    await box.getByLabel('Instructions').fill('Upload the signed register as a PDF.');
    await shot(page, 'assign-task');
    await box.getByRole('button', {name: /Assign task/}).click();
    await box.waitFor({state: 'detached'});
    await page.getByRole('heading', {name: 'Submit the weekly attendance record'}).waitFor();
  });
  await step('record a submission with a file attachment', async () => {
    await page.getByRole('button', {name: 'Record submission'}).first().click();
    const box = dialog(page, 'A contribution, recorded.');
    await box.getByLabel('Record / submission notes').fill('Register received for week 48.');
    await box.getByLabel('Upload completed work').setInputFiles(tempFile('register.txt', 'Week 48 register\nAll present.'));
    await box.getByRole('button', {name: /Save submission/}).click();
    await box.waitFor({state: 'detached', timeout: 20000});
    await page.getByText(/Awaiting review/).first().waitFor();
  });
  await step('download the attachment', async () => {
    await page.locator('.staff-submissions summary').first().click();
    const download = page.waitForEvent('download', {timeout: 15000});
    await page.locator('.staff-file').first().click();
    await download;
  });
  await step('review, complete and reopen the task', async () => {
    await page.getByRole('button', {name: /Review & complete/}).click();
    await page.getByRole('button', {name: 'Reopen task'}).waitFor();
    await page.getByRole('button', {name: 'Reopen task'}).click();
    await page.getByRole('button', {name: 'Record submission'}).first().waitFor();
  });
  await step('task filters', async () => {
    await page.getByLabel('Filter task status').selectOption('Completed');
    await page.getByText('No matching tasks').waitFor();
    await page.getByLabel('Filter task status').selectOption('all');
    await page.getByLabel('Search staff tasks').fill('attendance');
    await page.getByRole('heading', {name: 'Submit the weekly attendance record'}).waitFor();
    await page.getByLabel('Search staff tasks').fill('');
  });
}

async function profileAndAchievements(page) {
  await goto(page, '/workspace/school');
  await step('edit the school profile', async () => {
    await page.locator('.school-profile-form').getByRole('button', {name: 'Edit', exact: true}).click();
    await page.getByLabel('Legal / registered name').fill('Riverdale Public School Trust');
    await page.getByRole('button', {name: /Save/}).first().click();
    // Edits happen inline; the field keeps the value and the save state confirms it.
    await page.getByText(/All changes saved|Saved/).first().waitFor();
    if (await page.getByLabel('Legal / registered name').inputValue() !== 'Riverdale Public School Trust') throw new Error('Legal name was not kept after saving');
  });
  await step('change the default language', async () => {
    // In edit mode the language is an inline pop-up button.
    const language = page.getByLabel('Default language');
    await language.waitFor();
    if (await language.evaluate(el => el.tagName) === 'SELECT') await language.selectOption({index: 0});
    await page.getByRole('button', {name: 'Done'}).first().click();
  });
  await step('add an achievement with a certificate', async () => {
    await page.getByRole('button', {name: 'Add achievement'}).click();
    const box = dialog(page, 'A milestone worth celebrating.');
    await box.getByLabel('Achievement / certificate title').fill('Green School Award 2026');
    await box.getByLabel('Awarded / issued by').fill('State Education Board');
    await box.getByLabel('Upload certificate').setInputFiles({name: 'certificate.png', mimeType: 'image/png', buffer: pngBytes});
    await box.getByRole('button', {name: /Add achievement/}).click();
    await box.waitFor({state: 'detached', timeout: 20000});
    await page.getByRole('heading', {name: 'Green School Award 2026'}).waitFor();
  });
  await step('view and edit the achievement', async () => {
    await page.getByRole('button', {name: /View details/}).first().click();
    const box = dialog(page, 'Green School Award 2026');
    await shot(page, 'achievement-preview');
    await closeDialogWith(page, 'button', 'Green School Award 2026');
    await page.locator('.achievement-card').getByRole('button', {name: 'Edit'}).click();
    const edit = dialog(page, 'Update your school milestone');
    await edit.getByLabel('Achievement details').fill('Recognised for campus-wide recycling.');
    await edit.getByRole('button', {name: /Save achievement/}).click();
    await edit.waitFor({state: 'detached', timeout: 20000});
  });
  await step('edit reply hours', async () => {
    // Reply hours open as an inline form below the summary.
    await page.getByRole('button', {name: 'Edit reply hours'}).click();
    await page.locator('.reply-hours-settings form').waitFor();
    await page.locator('.reply-hours-settings').getByRole('button', {name: /Cancel/}).click();
  });
}

async function brandingAndSettings(page) {
  await goto(page, '/workspace/branding');
  await step('branding: colour, monogram, preview tabs, save', async () => {
    await page.getByRole('button', {name: 'Lake'}).click();
    await page.getByLabel('School monogram').fill('RPS');
    for (const tab of ['Report card', 'Portal', 'Receipt']) await page.locator('.document-preview .segmented').getByRole('button', {name: tab}).click();
    await page.getByLabel('Upload campus logo').or(page.getByLabel('School logo')).first().setInputFiles({name: 'logo.png', mimeType: 'image/png', buffer: pngBytes});
    await page.locator('form').getByRole('button', {name: /Save/}).first().click();
    await page.waitForTimeout(1200);
    expect(await page.getByRole('button', {name: 'Lake'}).getAttribute('aria-pressed') === 'true', 'colour not saved');
  });
  await goto(page, '/workspace/settings');
  await step('settings: export snapshot', async () => {
    const download = page.waitForEvent('download', {timeout: 15000});
    await page.getByRole('button', {name: /Export data/}).click();
    expect((await download).suggestedFilename().endsWith('.json'), 'export is not JSON');
  });
  await step('settings: pause and restore, retention hold', async () => {
    await page.getByRole('button', {name: 'Pause demo'}).click();
    await page.getByRole('button', {name: 'Restore workspace'}).click();
    const hold = page.getByRole('switch', {name: /Retention hold/});
    await hold.check();
    expect(await page.getByRole('button', {name: 'Schedule removal'}).isDisabled(), 'removal not blocked by hold');
    await hold.uncheck();
  });
  await step('settings: schedule and cancel removal', async () => {
    await page.getByRole('button', {name: 'Schedule removal'}).click();
    const box = dialog(page, 'Schedule a careful goodbye');
    const school = await page.locator('.app-sidebar .app-school-name').innerText();
    await box.getByRole('textbox').fill(school);
    await box.getByRole('button', {name: 'Schedule demo removal'}).click();
    await box.waitFor({state: 'detached'});
    await page.getByRole('button', {name: /Cancel scheduled removal/}).click();
  });
  await step('settings: reset dialog keeps workspace', async () => {
    await page.getByRole('button', {name: 'Reset demo'}).click();
    const box = dialog(page, 'Begin with a fresh workspace?');
    expect(await box.getByRole('button', {name: 'Reset local demo'}).isDisabled(), 'reset enabled without confirmation');
    await box.getByRole('button', {name: 'Keep workspace'}).click();
    await box.waitFor({state: 'detached'});
  });
}

async function mobileChecks(page) {
  await goto(page, '/workspace');
  await step('mobile drawer opens, navigates and closes with Escape', async () => {
    await page.getByRole('button', {name: 'Open sidebar'}).click();
    await page.locator('.app-sidebar').waitFor({state: 'visible'});
    await shot(page, 'mobile-drawer');
    await page.keyboard.press('Escape');
    await page.locator('.app-sidebar').waitFor({state: 'hidden'});
    await page.getByRole('button', {name: 'Open sidebar'}).click();
    await page.locator('.app-sidebar').getByRole('link', {name: 'Departments'}).click();
    await page.waitForURL(/\/workspace\/departments/);
    await page.locator('.app-sidebar').waitFor({state: 'hidden'});
  });
  await step('mobile drawer closes from the scrim', async () => {
    await page.getByRole('button', {name: 'Open sidebar'}).click();
    await page.locator('.app-nav-scrim').click({position: {x: 360, y: 400}});
    await page.locator('.app-sidebar').waitFor({state: 'hidden'});
  });
  await step('mobile account sheet', async () => {
    await page.getByRole('button', {name: 'Open owner profile'}).click();
    await shot(page, 'mobile-account');
    await closeDialogWith(page, 'button', 'Your account');
  });
  await step('mobile invite sheet fits the screen', async () => {
    await page.getByRole('button', {name: 'Invite a teammate'}).first().click();
    const box = dialog(page, 'Invite a teammate');
    const bounds = await box.boundingBox();
    expect(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1, 'invite sheet wider than the screen');
    await closeDialogWith(page, 'escape', 'Invite a teammate');
  });
}

/* ------------------------------------------------------------------------------------------------ */

const templates = ['Mathematics', 'Science', 'Languages', 'Performing Arts', 'Sports & Physical Education', 'Counselling', 'Learning Support',
  'Administration', 'School leader', 'Teacher', 'Admissions', 'Student office', 'Academics', 'Examinations', 'Finance', 'HR', 'Communications',
  'Transport', 'Library', 'Inventory', 'Health & wellbeing', 'Front office', 'Hostel & meals', 'School IT', 'Custom department'];
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const run = name => !only || only.includes(name);

// CDP=http://127.0.0.1:9333 reuses an already signed-in debugging browser for the desktop flows (development aid).
const browser = process.env.CDP ? await chromium.connectOverCDP(process.env.CDP) : await chromium.launch({channel: 'msedge'});
const allErrors = [];
try {
  console.log('Desktop 1440x900');
  const desktop = process.env.CDP ? browser.contexts()[0] : await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, acceptDownloads: true});
  const page = process.env.CDP ? desktop.pages().find(item => item.url().includes('/workspace')) : await desktop.newPage();
  allErrors.push(watch(page, '[desktop]'));
  currentPage = page;
  if (!process.env.CDP) await ownerSession(page);
  if (run('shell')) await shellChecks(page);
  if (run('people')) await invitesAndImports(page);
  if (run('classes')) await classes(page);
  if (run('academics')) await academics(page);
  if (run('campuses')) await campuses(page);
  // Default: a representative set of department templates; TEMPLATES=all exercises every template.
  const templateSet = process.env.TEMPLATES === 'all' ? templates : process.env.TEMPLATES ? templates.slice(0, Number(process.env.TEMPLATES)) : ['Mathematics', 'Finance', 'Admissions', 'Library', 'Custom department'];
  if (run('departments')) await departments(page, templateSet);
  if (run('tasks')) await staffTasks(page);
  if (run('profile')) await profileAndAchievements(page);
  if (run('settings')) await brandingAndSettings(page);
  if (run('routes')) await routeWalk(page, 'desktop');
  if (!process.env.CDP) await desktop.close();

  for (const [width, height, label, mobile] of [[1024, 768, 'tablet', false], [390, 844, 'phone', true]]) {
    if (!run('routes') && !(mobile && run('mobile'))) continue;
    console.log(`${label} ${width}x${height}`);
    const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile});
    const view = await context.newPage();
    allErrors.push(watch(view, `[${label}]`));
    currentPage = view;
    await ownerSession(view);
    if (mobile && run('mobile')) await mobileChecks(view);
    // Every route in both themes at desktop; tablet in light and phone in dark unless FULL_THEMES=1.
    if (run('routes')) await routeWalk(view, label, process.env.FULL_THEMES ? ['light', 'dark'] : [mobile ? 'dark' : 'light']);
    await context.close();
  }
} finally {
  if (!process.env.CDP) await browser.close();
}

const errors = [...new Set(allErrors.flat())];
for (const error of errors) fail('runtime error', error);
console.log(`\n${passes.length} checks passed, ${failures.length} failed.`);
if (failures.length) {
  console.log(failures.map(item => ' - ' + item).join('\n'));
  process.exit(1);
}
