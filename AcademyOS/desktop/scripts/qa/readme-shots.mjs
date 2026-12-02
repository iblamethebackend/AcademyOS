// Captures the README screenshots into ../../docs/screenshots (repo root).
// Needs the live-backend server (default http://127.0.0.1:3001) and the seeded QA accounts.
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3001';
const out = new URL('../../../../docs/screenshots/', import.meta.url);
mkdirSync(out, {recursive: true});
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const shots = [
  {name: 'landing', path: '/'},
  {name: 'sign-in', path: '/login'},
  {name: 'owner-workspace', email: 'owner'},
  {name: 'director', email: 'director'},
  {name: 'teacher', email: 'teacher'},
  {name: 'finance', email: 'finance'},
  {name: 'admissions', email: 'admissions'},
  {name: 'hr', email: 'hr'},
  {name: 'family', email: 'parent'},
  {name: 'teacher-mobile', email: 'teacher', mobile: true},
];

const browser = await chromium.launch({channel: 'msedge'});
for (const theme of ['light', 'dark']) for (const shot of shots) {
  if (theme === 'dark' && ['sign-in', 'teacher-mobile', 'admissions', 'hr'].includes(shot.name)) continue;
  const context = await browser.newContext(shot.mobile
    ? {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}
    : {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, colorScheme: theme});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  try {
    if (shot.email) {
      await page.goto(base + '/login', {waitUntil: 'networkidle'});
      await page.getByLabel(/email/i).first().fill(`${shot.email}@qa.academyos.test`);
      await page.getByLabel(/^password$/i).first().fill(password);
      await page.getByRole('button', {name: /^(sign in|log in|continue)/i}).first().click();
      await page.waitForURL(url => !/^\/(login|dashboard)/.test(url.pathname), {timeout: 90000});
    } else await page.goto(base + shot.path, {waitUntil: 'networkidle'});
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(2000);
    await page.screenshot({path: new URL(`${shot.name}-${theme}.png`, out)});
    console.log('ok', shot.name, theme, new URL(page.url()).pathname);
  } catch (e) { console.log('FAIL', shot.name, theme, e.message.split('\n')[0]); }
  await context.close();
}
await browser.close();
