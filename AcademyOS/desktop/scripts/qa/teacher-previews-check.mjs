// Teacher workspace and role-preview QA.
// Visits every teacher route and all 27 /platform/preview/<role> slugs at desktop and phone widths,
// exercises the main interactions, and fails on page errors, console errors or horizontal overflow.
//
// Usage: node scripts/qa/teacher-previews-check.mjs            (needs the dev server on BASE_URL, default http://127.0.0.1:3000)
//        ONLY=teacher|previews  THEME=light|dark
import {chromium} from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const only = process.env.ONLY;
const theme = process.env.THEME === 'dark' ? 'dark' : 'light';
const teacherRoutes = ['/teacher', '/teacher/classes', '/teacher/timetable', '/teacher/attendance', '/teacher/lessons', '/teacher/assignments', '/teacher/assessments', '/teacher/inbox', '/teacher/work'];
const slugs = ['access', 'school-admin', 'director', 'principal', 'school-office', 'academic-head', 'operations-head', 'subject-teacher', 'class-teacher', 'student', 'guardian', 'admissions', 'timetable', 'exams', 'finance', 'hr', 'library', 'transport', 'facilities', 'communications', 'laboratories', 'arts', 'sports', 'counseling', 'medical', 'it', 'board'];
const viewports = {desktop: {width: 1440, height: 900}, tablet: {width: 1024, height: 768}, mobile: {width: 390, height: 844}};
// Dev-server chatter that is not an application error.
const noise = [/\[HMR\]/, /Fast Refresh/, /React DevTools/, /webpack-hmr/, /__nextjs/, /favicon/];
// Known issue in a foundation file (ui/mac-chrome.tsx, outside this area): HistoryControls calls setState from the
// Navigation API `currententrychange` event, which Next fires inside its history useInsertionEffect on back/forward.
// Reported rather than failed; the fix is to defer that update (queueMicrotask) in HistoryControls.
const knownFoundation = [/useInsertionEffect must not schedule updates/];
const known = new Map();

const failures = [];
let checks = 0;
let current = '';
function fail(message) { failures.push(`${current} :: ${message}`); console.log(`  ✗ ${current} · ${message}`); }
function ok(condition, message) { checks++; if (!condition) fail(message); return condition; }

const browser = await chromium.launch({channel: 'msedge'});

async function newPage(viewport) {
  const context = await browser.newContext({viewport, colorScheme: theme, isMobile: viewport.width < 600, hasTouch: viewport.width < 600, acceptDownloads: true});
  await context.addInitScript(value => { try { localStorage.setItem('academyos.landing-theme', value); } catch {} }, theme);
  const page = await context.newPage();
  page.on('pageerror', error => fail(`page error: ${error.message.split('\n')[0]}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (noise.some(pattern => pattern.test(text))) return;
    const first = text.split('\n')[0];
    if (knownFoundation.some(pattern => pattern.test(first))) { known.set(first, (known.get(first) || 0) + 1); return; }
    fail(`console error: ${text.split('\n')[0].slice(0, 220)}`);
  });
  page.on('response', response => {
    const url = response.url();
    if (response.status() >= 500 && url.startsWith(base)) fail(`HTTP ${response.status()} ${url.replace(base, '')}`);
  });
  return {context, page};
}

async function open(page, route) {
  // The shared dev server can drop a connection while it recompiles; retry once before failing.
  try { await page.goto(base + route, {waitUntil: 'domcontentloaded', timeout: 120000}); }
  catch { await page.waitForTimeout(3000); await page.goto(base + route, {waitUntil: 'domcontentloaded', timeout: 120000}); }
  // Hydrated: the shell reflects the stored theme and the teacher loader has finished.
  // The server renders the light theme, so also wait for React to attach to the shell before interacting.
  await page.waitForFunction(value => {
    const shell = document.querySelector(`.app-shell[data-theme="${value}"]`);
    return shell && Object.keys(shell).some(key => key.startsWith('__react')) && !document.querySelector('.tr-loading') && document.querySelector('.app-content')?.children.length;
  }, theme, {timeout: 90000});
  await page.waitForTimeout(250);
}

async function noOverflow(page, label) {
  const result = await page.evaluate(() => {
    const scroller = document.querySelector('.app-content-scroll');
    const offenders = [];
    if (scroller) {
      const limit = scroller.getBoundingClientRect().right + 1;
      for (const element of scroller.querySelectorAll('.app-content *')) {
        const box = element.getBoundingClientRect();
        if (!box.width || box.right <= limit) continue;
        // Content inside an intentional horizontal scroller is fine.
        let parent = element.parentElement, scrolls = false;
        while (parent && parent !== scroller) { const style = getComputedStyle(parent); if (/(auto|scroll|hidden|clip)/.test(style.overflowX) && parent.scrollWidth > parent.clientWidth - 1) { scrolls = true; break; } parent = parent.parentElement; }
        if (!scrolls) offenders.push((element.className && typeof element.className === 'string' ? '.' + element.className.trim().split(/\s+/).join('.') : element.tagName.toLowerCase()) + ` (${Math.round(box.right - limit)}px)`);
        if (offenders.length > 3) break;
      }
    }
    return {page: document.documentElement.scrollWidth - innerWidth, pane: scroller ? scroller.scrollWidth - scroller.clientWidth : 0, offenders};
  });
  ok(result.page <= 1 && result.pane <= 1 && !result.offenders.length, `${label}: horizontal overflow page=${result.page}px pane=${result.pane}px ${result.offenders.join(', ')}`);
}

const openDialogs = page => page.locator('dialog[open]');
async function expectDialog(page, label) {
  try { await openDialogs(page).last().waitFor({state: 'visible', timeout: 5000}); return ok(true, label); }
  catch { return ok(false, `${label}: dialog did not open`); }
}
async function closeDialogs(page, how = 'escape') {
  for (let i = 0; i < 4 && await openDialogs(page).count(); i++) {
    if (how === 'backdrop') await page.mouse.click(4, 4);
    else if (how === 'button') await openDialogs(page).last().locator('.modal-head .icon-button').click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(260);
  }
  ok(await openDialogs(page).count() === 0, `dialog still open after ${how}`);
}
async function expectToast(page, selector, label) {
  try { await page.locator(selector + '.is-visible').waitFor({state: 'visible', timeout: 4000}); ok(true, label); }
  catch { ok(false, `${label}: no visible toast`); }
}
async function step(label, action) {
  try { await action(); }
  catch (error) { fail(`${label}: ${error.message.split('\n')[0]}`); }
}

/* ---------------- Teacher workspace ---------------- */
async function teacherDesktop() {
  current = `teacher desktop ${theme}`;
  console.log(`\n${current}`);
  const {context, page} = await newPage(viewports.desktop);
  for (const route of teacherRoutes) {
    await step(`load ${route}`, async () => { await open(page, route); await noOverflow(page, route); });
  }

  await step('shell: search, notifications, account, theme, sidebar, history', async () => {
    await open(page, '/teacher');
    await page.keyboard.press('Control+k');
    await expectDialog(page, 'Ctrl+K opens search');
    await page.keyboard.type('attend');
    ok(await page.locator('dialog[open] .tr-search-results a').count() >= 1, 'search shows attendance result');
    // Like Spotlight, the first Escape clears the search field and the second closes the sheet.
    await page.keyboard.press('Escape');
    ok(await page.locator('dialog[open] input').inputValue() === '', 'first Escape clears the field');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(260);
    ok(!await openDialogs(page).count(), 'second Escape closes search');
    await page.locator('.app-global-search button').click();
    await expectDialog(page, 'search trigger opens search');
    await closeDialogs(page, 'backdrop');

    await page.locator('.app-top-actions a[href="/teacher/inbox"]').click();
    await page.waitForURL('**/teacher/inbox');
    ok(true, 'notifications open inbox');

    await page.locator('.app-avatar').click();
    await expectDialog(page, 'account sheet opens');
    ok(await page.locator('dialog[open]').getByText('Exit preview').count() === 1, 'account sheet offers exit');
    await closeDialogs(page, 'button');

    const shell = page.locator('.app-shell');
    const before = await shell.getAttribute('data-theme');
    await page.locator('.mac-appearance').click();
    await page.waitForTimeout(500);
    ok(await shell.getAttribute('data-theme') !== before, 'appearance switch changes theme');
    await page.locator('.mac-appearance').click();
    await page.waitForTimeout(500);

    await page.locator('.app-sidebar .mac-light--minimize').click();
    ok(await shell.getAttribute('data-sidebar-collapsed') === 'true', 'yellow light hides sidebar');
    await page.locator('.mac-toolbar-lights .mac-light--minimize').click();
    ok(await shell.getAttribute('data-sidebar-collapsed') === 'false', 'yellow light shows sidebar');

    await page.locator('.app-sidebar a[href="/teacher/timetable"]').click();
    await page.waitForURL('**/teacher/timetable');
    await page.locator('.mac-history button[aria-label="Back"]').click();
    await page.waitForURL(url => url.pathname === '/teacher/inbox');
    await page.locator('.mac-history button[aria-label="Forward"]').click();
    await page.waitForURL('**/teacher/timetable');
    ok(true, 'back and forward');
  });

  await step('today: priorities toggle', async () => {
    await open(page, '/teacher');
    const box = page.locator('.tr-check-task').first();
    await box.check();
    ok(await page.locator('.tr-task-item.is-done').count() === 1, 'task marked done');
    await box.uncheck();
  });

  await step('timetable: weeks, session sheet, cover', async () => {
    await open(page, '/teacher/timetable');
    const range = await page.locator('.tr-week-switch > span').textContent();
    await page.getByRole('button', {name: 'Next teaching week'}).click();
    ok(await page.locator('.tr-week-switch > span').textContent() !== range, 'next week changes range');
    await page.getByRole('button', {name: 'This week'}).click();
    await page.locator('.tr-timetable-slot').first().click();
    await expectDialog(page, 'session sheet opens');
    await closeDialogs(page, 'escape');
    await page.getByRole('button', {name: /Accept cover/}).click();
    await expectToast(page, '.tr-toast', 'cover accepted toast');
  });

  await step('attendance: mark, review, finalize, correction', async () => {
    await open(page, '/teacher/attendance');
    const first = page.locator('.tr-attendance-row').nth(4);
    await first.locator('button.is-absent').click();
    ok(await first.locator('button.is-absent[aria-pressed="true"]').count() === 1, 'absent marked');
    await page.getByRole('button', {name: 'Mark remaining present'}).click();
    await expectToast(page, '.tr-toast', 'mark remaining toast');
    await page.getByRole('button', {name: /Review attendance/}).click();
    await expectDialog(page, 'review sheet opens');
    await page.getByRole('button', {name: /Finalize preview/}).click();
    await expectToast(page, '.tr-toast', 'finalize toast');
    ok(await page.locator('.tr-register-heading .tr-badge').textContent().then(text => text.includes('Finalized')), 'register finalized');
    await page.getByRole('button', {name: 'Request correction'}).click();
    await expectDialog(page, 'correction sheet opens');
    await page.locator('dialog[open] textarea').fill('Meera Shah was present; marked absent by mistake.');
    await page.getByRole('button', {name: /Save correction request/}).click();
    await expectToast(page, '.tr-toast', 'correction toast');
    ok(await page.getByRole('button', {name: 'Correction requested'}).isDisabled(), 'correction locked');
  });

  await step('lessons: create, tabs, open plan', async () => {
    await open(page, '/teacher/lessons');
    await page.getByRole('button', {name: /New lesson plan/}).click();
    await expectDialog(page, 'new lesson sheet');
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Lesson title').fill('Decimals on a number line');
    await dialog.getByLabel('Unit').fill('Fractions & decimals');
    await dialog.getByLabel('Learning objective').fill('Place tenths and hundredths on a number line.');
    await dialog.getByLabel('Activities & timing').fill('Warm-up\nNumber line walk\nExit ticket');
    await dialog.getByRole('button', {name: /Save lesson plan/}).click();
    await expectToast(page, '.tr-toast', 'lesson saved toast');
    ok(await page.getByRole('heading', {name: 'Decimals on a number line'}).count() === 1, 'new lesson card shown');
    for (const tab of ['Teaching resources', 'Coverage', 'Lesson plans']) {
      await page.locator('.tr-learning-tabs').getByRole('button', {name: tab}).click();
      ok(await page.locator(`.tr-learning-tabs button[aria-pressed="true"]`).textContent() === tab, `${tab} tab selected`);
    }
    await page.getByRole('button', {name: /Open plan/}).first().click();
    await expectDialog(page, 'open plan sheet');
    await closeDialogs(page, 'escape');
  });

  await step('assignments: create, filter, review and release feedback', async () => {
    await open(page, '/teacher/assignments');
    await page.getByRole('button', {name: /New assignment/}).click();
    await expectDialog(page, 'new assignment sheet');
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Assignment title').fill('Decimal shopping list');
    await dialog.getByLabel('Instructions').fill('Price five items and add the totals with decimals.');
    await dialog.getByRole('button', {name: /Save assignment draft/}).click();
    await expectToast(page, '.tr-toast', 'assignment saved toast');
    await page.locator('.tr-segments').getByRole('button', {name: 'Draft'}).click();
    ok(await page.locator('.tr-assignment-card').count() >= 2, 'draft filter shows drafts');
    await page.locator('.tr-segments').getByRole('button', {name: 'All'}).click();
    await page.getByRole('button', {name: /Review work/}).first().click();
    await expectDialog(page, 'review sheet');
    const review = page.locator('dialog[open]');
    await review.locator('.tr-submission-people button').nth(4).click();
    await review.getByLabel('Assignment score').fill('9');
    await review.getByLabel('Private assignment feedback').fill('Strong visual models.');
    await review.getByRole('button', {name: 'Save feedback draft'}).click();
    await expectToast(page, '.tr-toast', 'feedback toast above sheet');
    ok(await page.locator('.tr-toast').evaluate(element => !element.showPopover || element.matches(':popover-open')), 'toast sits in the top layer above the sheet');
    await review.getByRole('button', {name: /Release feedback preview/}).click();
    await page.locator('dialog[open]').last().getByRole('button', {name: /Confirm preview release/}).click();
    await expectToast(page, '.tr-toast', 'release toast');
    await page.locator('dialog[open]').getByRole('button', {name: /^Done/}).click();
    await page.waitForTimeout(260);
    ok(!await openDialogs(page).count(), 'review sheet closed');
  });

  await step('assessments: complete marks and submit', async () => {
    await open(page, '/teacher/assessments');
    const missing = page.locator('tr.tr-missing').first();
    await missing.locator('select').selectOption('Score');
    await missing.locator('input[type="number"]').fill('15');
    ok(await page.locator('tr.tr-missing').count() === 0, 'missing entry completed');
    await page.getByRole('button', {name: /Review marks/}).click();
    await expectDialog(page, 'marks review sheet');
    await page.getByRole('button', {name: /Submit marks preview/}).click();
    await expectToast(page, '.tr-toast', 'marks submitted toast');
    ok(await page.locator('.tr-assessment-scheme .tr-badge').textContent().then(text => text.includes('Submitted')), 'sheet submitted');
  });

  await step('inbox: read, reply, draft message', async () => {
    await open(page, '/teacher/inbox');
    await page.locator('.tr-message-item').nth(1).click();
    ok(await page.locator('.tr-message-item[aria-pressed="true"] strong i').count() === 0, 'opened message marked read');
    await page.locator('.tr-reply-form textarea').fill('Thank you. Thursday at 15:30 works well.');
    await page.getByRole('button', {name: /Add preview reply/}).click();
    await expectToast(page, '.tr-toast', 'reply toast');
    ok(await page.locator('.tr-message-bubble.reply').count() === 1, 'reply bubble shown');
    await page.getByRole('button', {name: /New class message/}).click();
    await expectDialog(page, 'message sheet');
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Subject').fill('Fractions week');
    await dialog.getByLabel('Message').fill('This week we explore equivalent fractions at home.');
    await dialog.getByRole('button', {name: /Review audience/}).click();
    await dialog.getByRole('button', {name: /Save message draft/}).click();
    await expectToast(page, '.tr-toast', 'draft toast');
    ok(await page.locator('.tr-learning-tabs button[aria-pressed="true"]').textContent().then(text => text.startsWith('Drafts (1)')), 'drafts tab shows draft');
    for (const tab of ['School notices', 'Meetings', 'Conversations']) await page.locator('.tr-learning-tabs').getByRole('button', {name: tab}).click();
    ok(await page.locator('.app-sidebar a[href="/teacher/inbox"] small').count() === 0 && await page.locator('.app-top-actions a[href="/teacher/inbox"] i').count() === 0, 'unread badges clear once messages are read');
  });

  await step('tasks & leave: toggle, request, cancel', async () => {
    await open(page, '/teacher/work');
    await page.locator('.tr-check-task').first().check();
    ok(await page.locator('.tr-task-item.is-done').count() === 1, 'task toggled');
    await page.locator('.tr-learning-tabs').getByRole('button', {name: 'Leave & requests'}).click();
    await page.getByRole('button', {name: /Request leave/}).first().click();
    await expectDialog(page, 'leave sheet');
    await page.locator('dialog[open] textarea').fill('Family wedding out of town.');
    await page.getByRole('button', {name: /Save leave request/}).click();
    await expectToast(page, '.tr-toast', 'leave toast');
    await page.getByRole('button', {name: 'Cancel request'}).click();
    await expectDialog(page, 'cancel sheet');
    await page.getByRole('button', {name: 'Confirm cancellation'}).click();
    ok(await page.locator('.tr-leave-request .tr-badge').first().textContent() === 'Cancelled', 'leave cancelled');
  });

  await step('classes: roster sheet and learner', async () => {
    await open(page, '/teacher/classes?class=6a');
    await expectDialog(page, 'deep-linked class sheet');
    await page.locator('dialog[open] .tr-person-row .text-button').first().click();
    ok(await openDialogs(page).count() === 2, 'learner sheet stacks over roster');
    await closeDialogs(page, 'escape');
    await page.locator('.tr-search input').fill('zzz');
    ok(await page.locator('.tr-empty').count() === 1, 'empty search state');
  });
  await context.close();
}

async function teacherNarrow(kind) {
  current = `teacher ${kind} ${theme}`;
  console.log(`\n${current}`);
  const {context, page} = await newPage(viewports[kind]);
  for (const route of teacherRoutes) await step(`load ${route}`, async () => { await open(page, route); await noOverflow(page, route); });
  if (kind === 'mobile') {
    await step('drawer navigation', async () => {
      await open(page, '/teacher');
      const shell = page.locator('.app-shell');
      await page.locator('.app-nav-toggle').click();
      ok(await shell.getAttribute('data-sidebar-open') === 'true', 'menu opens drawer');
      await page.keyboard.press('Escape');
      ok(await shell.getAttribute('data-sidebar-open') === 'false', 'Escape closes drawer');
      await page.locator('.app-nav-toggle').click();
      await page.locator('.app-nav-scrim').click({position: {x: 370, y: 400}});
      ok(await shell.getAttribute('data-sidebar-open') === 'false', 'scrim closes drawer');
      await page.locator('.app-nav-toggle').click();
      await page.locator('.app-sidebar a[href="/teacher/timetable"]').click();
      await page.waitForURL('**/teacher/timetable');
      ok(await shell.getAttribute('data-sidebar-open') === 'false', 'drawer closes after navigation');
      await page.locator('.tr-day-tabs button').nth(2).click();
      ok(await page.locator('.tr-day-tabs button[aria-pressed="true"]').textContent().then(text => text.startsWith('Wed')), 'day tab selects Wednesday');
      await page.locator('.tr-mobile-day-schedule .icon-button').first().click();
      await expectDialog(page, 'session sheet on phone');
      await closeDialogs(page, 'button');
      await page.locator('.app-global-search button').click();
      await expectDialog(page, 'phone search');
      await closeDialogs(page, 'escape');
    });
  }
  await context.close();
}

/* ---------------- Role previews ---------------- */
const previewContent = [
  'Set up your school', 'Setup and access', 'Director Today', 'Approvals inbox', 'Visitor log',
  'School timetable', 'Campus operations', 'My day', 'My day', 'Student Today', 'Parent Home',
  'Enquiry pipeline', 'School timetable', 'Exam datesheets', 'Fee ledger', 'Staff register', 'Circulation desk',
  'Fleet and routes', 'Maintenance work orders', 'Department notices', 'Science labs', 'Rehearsal schedule',
  'Sports & PE', 'Counselling', 'Visit log', 'IT and Systems', 'Institutional overview',
];

async function openRole(page, slug) {
  const response = await page.goto(base + '/platform/preview/' + slug, {waitUntil:'domcontentloaded',timeout:90000});
  ok(response?.status() === 200, 'preview returns HTTP 200');
  await page.waitForFunction(()=>{
    const root=document.querySelector('.mac-window, .mac-entry-window');
    return root && Object.keys(root).some(key=>key.startsWith('__react'));
  },null,{timeout:20000});
  await page.getByRole('heading', {name:previewContent[slugs.indexOf(slug)],exact:true}).first().waitFor({state:'visible',timeout:10000});
  ok(await page.locator('.mac-window, .mac-entry-window').count() === 1, 'uses the macOS workspace');
  const errors = await page.getByText('This workflow is outside the sample workspace.', {exact: true}).all();
  ok(!errors.length, 'all visible registers load');
  await noOverflow(page, slug);
}

async function previewActions(page) {
  current = 'preview workflow checks';
  await step('register a sample school', async () => {
    await openRole(page, 'access');
    await page.getByRole('button', {name: 'Continue', exact: true}).click();
    await page.getByRole('textbox', {name: 'Verification code'}).fill('123456');
    await page.getByRole('button', {name: 'Verify sample email'}).click();
    await page.getByRole('link', {name: 'Open sample workspace'}).click();
    await page.getByRole('heading', {name: 'Setup and access'}).waitFor();
    await page.getByRole('button', {name: 'Your account'}).click();
    const selector = page.getByLabel('Switch dashboard preview');
    ok(await selector.locator('option').count() === slugs.length, 'account switcher lists all roles');
    await selector.selectOption('director');
    await page.waitForURL('**/platform/preview/director');
  });
  await step('navigate Director sections', async () => {
    await page.locator('.app-sidebar').getByRole('link', {name: 'Classes today', exact: true}).click();
    await page.waitForURL(url=>url.hash==='#director-preview-classes-today');
    ok(await page.locator('.wn-link[aria-current="page"]').getAttribute('aria-label') === 'Classes today', 'Director navigation changes the view');
  });
  await step('check a visitor out', async () => {
    await openRole(page, 'school-office');
    await page.getByRole('button', {name: 'Check out Priya Sen'}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Check out', exact: true}).click();
    await page.getByRole('button', {name: 'Visit history', exact: true}).click();
    await page.getByRole('heading', {name: 'Priya Sen', exact: true}).waitFor();
    await page.getByRole('button', {name: /^On campus/}).click();
    ok(!(await page.getByRole('heading', {name: 'Priya Sen', exact: true}).count()), 'checking out moves the visitor to history');
  });
  await step('publish a sample datesheet', async () => {
    await openRole(page, 'exams');
    await page.getByRole('button', {name: 'Publish Mathematics term assessment'}).click();
    await page.getByRole('dialog').getByRole('button', {name: 'Publish to calendar', exact: true}).click();
    await page.getByText('Exam published.', {exact: false}).waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button', {name: 'Publish Mathematics term assessment'}).waitFor();
  });
  await step('switch students and acknowledge a notice', async () => {
    await openRole(page,'guardian');
    await page.getByLabel('Switch student').selectOption('s2');
    await page.getByText('Algebra practice', {exact:true}).click();
    await page.getByText('Solve questions 1–6', {exact:false}).waitFor();
    await page.getByText('Winter concert arrangements', {exact:true}).click();
    await page.getByRole('button', {name:'Acknowledge notice', exact:true}).click();
    await page.getByText('Acknowledged', {exact:false}).first().waitFor();
  });
  await step('open teacher attendance without leaving the preview', async () => {
    await openRole(page,'subject-teacher');
    await page.getByRole('link',{name:'Attendance',exact:true}).first().click();
    await page.waitForURL(url=>url.hash==='#sample-attendance');
    await page.getByRole('heading',{name:'Attendance',exact:true}).waitFor();
    await page.getByRole('link',{name:'Open register',exact:true}).first().click();
    await page.getByRole('combobox',{name:'Attendance for Aarav Mehta'}).selectOption('Present');
    await page.getByRole('button',{name:'Review attendance',exact:true}).click();
    await page.getByRole('button',{name:'Finalize attendance',exact:true}).click();
    await page.getByText('Finalized',{exact:true}).first().waitFor();
  });
}

async function previews(kind) {
  const {context,page} = await newPage(viewports[kind]);
  await page.route('**/api/**', route=>{
    const pathname=new URL(route.request().url()).pathname;
    if (['staff','workspace','teacher','family','account','invitations'].includes(pathname.split('/')[2])) {
      fail('preview attempted a signed-in request: '+pathname);
      return route.abort();
    }
    return route.continue();
  });
  for (const slug of slugs) {
    current = 'preview '+slug+' '+kind+' '+theme;
    await step('load',()=>openRole(page,slug));
  }
  if(kind==='desktop') await previewActions(page);
  if(kind==='mobile') {
    current='preview drawer on mobile';
    await step('navigate with the Director drawer',async ()=>{
      await openRole(page,'director');
      await page.getByRole('button',{name:'Open sidebar'}).click();
      const shell=page.locator('.workspace-navigation-shell');
      ok(await shell.getAttribute('data-sidebar-open')==='true','drawer opens');
      await page.locator('.app-sidebar').getByRole('link',{name:'Classes today',exact:true}).click();
      ok(await shell.getAttribute('data-sidebar-open')==='false','drawer closes after selecting a view');
      await noOverflow(page,'after drawer navigation');
    });
  }
  await context.close();
}
const started = Date.now();
if (only !== 'previews') { await teacherDesktop(); await teacherNarrow('tablet'); await teacherNarrow('mobile'); }
if (only !== 'teacher') { await previews('desktop'); await previews('tablet'); await previews('mobile'); }
await browser.close();

console.log(`\n${checks} checks · ${failures.length} failures · ${Math.round((Date.now() - started) / 1000)}s`);
if (known.size) console.log('Known foundation console errors (not counted): ' + [...known].map(([text, count]) => `${text} ×${count}`).join('; '));
if (failures.length) {
  console.log('\nFAILURES\n' + [...new Set(failures)].join('\n'));
  process.exitCode = 1;
}
