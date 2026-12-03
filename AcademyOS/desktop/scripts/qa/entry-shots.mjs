// Screenshots the account entry pages at several sizes in light and dark.
// Usage: BASE_URL=http://127.0.0.1:3001 node scripts/qa/entry-shots.mjs [outDir] [routeFilter] [sizes] [themes]
// Signed-in routes use "route@account", e.g. "/dashboard@safeguarding".
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3001';
const [out = 'test-results/entry2', filter = '', sizeArg = '1440x900,1024x768,768x1024,390x844', themeArg = 'light,dark'] = process.argv.slice(2);
const routes = ['/', '/login', '/signup', '/signup/join', '/signup/verified', '/register-school', '/reset-password', '/invite/accept', '/invite/accept?code=ABCD-EFGH-JKLM', '/book-a-demo', '/dashboard@safeguarding']
  .filter(route => !filter || filter.split(',').some(part => route.includes(part)));
const sizes = sizeArg.split(',').map(size => size.split('x').map(Number));
const themes = themeArg.split(',');
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
mkdirSync(out, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
const sessions = new Map();
async function contextFor(account, width, height, theme) {
  const key = `${account}|${width}|${theme}`;
  if (sessions.has(key)) return sessions.get(key);
  const context = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
  await context.addInitScript(value => { try { localStorage.setItem('academyos.landing-theme', value); } catch {} }, theme);
  if (account) {
    const page = await context.newPage();
    await page.goto(base + '/login', {waitUntil: 'networkidle', timeout: 300000});
    await page.getByLabel('Email', {exact: true}).fill(`${account}@qa.academyos.test`);
    await page.getByLabel('Password', {exact: true}).fill(password);
    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'), {timeout: 90000});
    await page.close();
  }
  sessions.set(key, context);
  return context;
}
for (const [width, height] of sizes) for (const theme of themes) for (const entry of routes) {
  const [route, account] = entry.split('@');
  const context = await contextFor(account, width, height, theme);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
  try {
    await page.goto(base + route, {waitUntil: 'networkidle', timeout: 300000});
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const name = (route === '/' ? 'home' : route.slice(1).replace(/[/?=&]/g, '_')) + (account ? '-' + account : '');
    await page.screenshot({path: `${out}/${name}-${width}-${theme}.png`, fullPage: true});
    console.log(`${name} ${width} ${theme} -> ${new URL(page.url()).pathname}${overflow > 0 ? ` OVERFLOW ${overflow}px` : ''}${errors.length ? ' ERR ' + errors.join(' | ') : ''}`);
  } catch (e) { console.log(`FAIL ${route} ${width} ${theme}: ${e.message.split('\n')[0]}`); }
  await page.close();
}
for (const context of sessions.values()) await context.close();
await browser.close();
