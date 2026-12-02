// Captures README screenshots of every dashboard into <repo>/docs/screenshots and
// rewrites the gallery between <!-- gallery:start --> and <!-- gallery:end --> in the root README.
// Needs: live-backend server (BASE_URL, default :3001), demo server (DEMO_URL, default :3000), seeded QA accounts.
import {chromium} from 'playwright';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const live = process.env.BASE_URL || 'http://127.0.0.1:3001';
const demo = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const repo = new URL('../../../../', import.meta.url);
const out = new URL('docs/screenshots/', repo);
mkdirSync(out, {recursive: true});
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;

const accounts = readFileSync(new URL('../../test-results/TEST-ACCOUNTS.md', import.meta.url), 'utf8')
  .split('\n').filter(line => line.includes('@qa.academyos.test'))
  .map(line => line.split('|').map(cell => cell.trim())).map(([, role, email]) => ({role: role.replace(/ — .*/, ''), email}));
const dark = new Set(['owner', 'director', 'teacher', 'finance', 'parent', 'principal']);
const subpages = {
  owner: [['People', '/workspace/people'], ['Campuses', '/workspace/campuses'], ['Departments', '/workspace/departments'], ['Academic year', '/workspace/academics'], ['Branding', '/workspace/branding']],
  teacher: [['Timetable', '/teacher/timetable'], ['Attendance', '/teacher/attendance'], ['Assignments', '/teacher/assignments'], ['Assessments', '/teacher/assessments']],
};
const previews = ['school-admin', 'director', 'principal', 'school-office', 'academic-head', 'operations-head', 'subject-teacher', 'class-teacher', 'student', 'guardian',
  'admissions', 'timetable', 'exams', 'finance', 'hr', 'library', 'transport', 'facilities', 'communications', 'laboratories', 'arts', 'sports', 'counseling', 'medical', 'it', 'board', 'access'];

const browser = await chromium.launch({channel: 'msedge'});
const gallery = {site: [], dashboards: [], subpages: [], previews: [], mobile: []};
const file = name => `docs/screenshots/${name}.png`;

async function capture({name, theme = 'light', mobile = false, run}) {
  if (only && !only.test(name)) return false;
  const context = await browser.newContext(mobile
    ? {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}
    : {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, colorScheme: theme});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  let ok = false;
  try {
    await run(page);
    await page.waitForLoadState('networkidle', {timeout: 60000}).catch(() => {});
    await page.waitForTimeout(1800);
    await page.screenshot({path: fileURLToPath(new URL(`${name}.png`, out))});
    ok = true;
    console.log('ok  ', name);
  } catch (e) { console.log('FAIL', name, e.message.split('\n')[0].slice(0, 140)); }
  await context.close();
  return ok;
}
async function signIn(page, email) {
  await page.goto(live + '/login', {waitUntil: 'networkidle', timeout: 120000});
  await page.getByLabel(/email/i).first().fill(email);
  await page.getByLabel(/^password$/i).first().fill(password);
  await page.getByRole('button', {name: /^(sign in|log in|continue)/i}).first().click();
  await page.waitForURL(url => !/^\/(login|dashboard)/.test(url.pathname), {timeout: 120000});
}

for (const [name, url, title] of [['landing', demo + '/', 'Landing page'], ['sign-in', live + '/login', 'Sign in'], ['register-school', demo + '/register-school', 'Register a school']]) {
  for (const theme of name === 'landing' ? ['light', 'dark'] : ['light'])
    if (await capture({name: `${name}-${theme}`, theme, run: page => page.goto(url, {waitUntil: 'networkidle', timeout: 120000})})) gallery.site.push([title + (theme === 'dark' ? ' (dark)' : ''), `${name}-${theme}`]);
}
for (const {role, email} of accounts) {
  const key = email.split('@')[0];
  for (const theme of dark.has(key) ? ['light', 'dark'] : ['light'])
    if (await capture({name: `dashboard-${key}-${theme}`, theme, run: page => signIn(page, email)})) gallery.dashboards.push([role + (theme === 'dark' ? ' (dark)' : ''), `dashboard-${key}-${theme}`]);
  for (const [label, path] of subpages[key] || [])
    if (await capture({name: `${key}-${label.toLowerCase().replace(/\s+/g, '-')}`, run: async page => { await signIn(page, email); await page.goto(live + path, {waitUntil: 'networkidle', timeout: 120000}); }}))
      gallery.subpages.push([`${role} · ${label}`, `${key}-${label.toLowerCase().replace(/\s+/g, '-')}`]);
}
for (const key of ['owner', 'teacher', 'finance', 'parent']) {
  const account = accounts.find(a => a.email.startsWith(key + '@'));
  if (account && await capture({name: `mobile-${key}`, mobile: true, run: page => signIn(page, account.email)})) gallery.mobile.push([account.role, `mobile-${key}`]);
}
for (const slug of previews)
  if (await capture({name: `preview-${slug}`, run: page => page.goto(`${demo}/platform/preview/${slug}`, {waitUntil: 'networkidle', timeout: 120000})})) gallery.previews.push([slug.replace(/-/g, ' '), `preview-${slug}`]);
await browser.close();

if (!only) {
  const grid = (items, columns) => {
    const rows = [];
    for (let i = 0; i < items.length; i += columns) {
      const chunk = items.slice(i, i + columns);
      rows.push('| ' + chunk.map(([title]) => `**${title}**`).join(' | ') + ' |');
      if (!i) rows.push('|' + ' --- |'.repeat(chunk.length));
      rows.push('| ' + chunk.map(([title, name]) => `<img src="${file(name)}" alt="${title}" width="100%">`).join(' | ') + ' |');
    }
    return rows.join('\n');
  };
  const section = ['<!-- gallery:start -->',
    '### Public site', grid(gallery.site, 2),
    '### Every dashboard (signed in as each seeded account)', grid(gallery.dashboards, 2),
    '### Inside the workspaces', grid(gallery.subpages, 2),
    '### On a phone', grid(gallery.mobile, 4),
    '### 27 interactive role previews', grid(gallery.previews, 3),
    '<!-- gallery:end -->'].join('\n\n');
  const readmeUrl = new URL('README.md', repo);
  const readme = readFileSync(readmeUrl, 'utf8');
  writeFileSync(readmeUrl, readme.replace(/<!-- gallery:start -->[\s\S]*<!-- gallery:end -->/, section));
  console.log(`Gallery: ${Object.values(gallery).flat().length} screenshots`);
}
