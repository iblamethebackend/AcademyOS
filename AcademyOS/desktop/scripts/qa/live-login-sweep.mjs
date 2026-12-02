// Signs in as every seeded QA account against a live-backend server and records where each lands.
// Usage: BASE_URL=http://127.0.0.1:3001 node scripts/qa/live-login-sweep.mjs [emailFilter] [WxH]
import {chromium} from 'playwright';
import {mkdirSync, readFileSync} from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3001';
const [filter = '', size = '1440x900'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const password = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';
const accounts = readFileSync(new URL('../../test-results/TEST-ACCOUNTS.md', import.meta.url), 'utf8')
  .split('\n').filter(line => line.includes('@qa.academyos.test'))
  .map(line => line.split('|').map(cell => cell.trim())).map(([, role, email, expected]) => ({role, email, expected}))
  .filter(account => account.email.includes(filter));
const out = `test-results/live/${size}`;
mkdirSync(out, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
const results = [];
for (const account of accounts) {
  const context = await browser.newContext({viewport: {width, height}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace(base, '').slice(0, 140)}`); });
  let landed = '', ok = false;
  try {
    await page.goto(base + '/login', {waitUntil: 'networkidle', timeout: 120000});
    await page.getByLabel(/email/i).first().fill(account.email);
    await page.getByLabel(/^password$/i).first().fill(password);
    await page.getByRole('button', {name: /^(sign in|log in|continue)/i}).first().click();
    await page.waitForURL(url => !/\/login(\?|$)/.test(url.pathname + url.search) && !url.pathname.startsWith('/dashboard'), {timeout: 90000});
    await page.waitForLoadState('networkidle', {timeout: 90000});
    await page.waitForTimeout(1500);
    landed = new URL(page.url()).pathname;
    ok = landed === account.expected || landed.startsWith(account.expected + '/');
    await page.screenshot({path: `${out}/${account.email.split('@')[0]}.png`});
  } catch (e) {
    landed = 'ERROR ' + e.message.split('\n')[0].slice(0, 160);
    await page.screenshot({path: `${out}/${account.email.split('@')[0]}-error.png`}).catch(() => {});
  }
  results.push({...account, landed, ok, errors: [...new Set(errors)]});
  console.log(`${ok ? 'PASS' : 'FAIL'} ${account.email.padEnd(36)} -> ${landed}${errors.length ? `  (${errors.length} errors)` : ''}`);
  for (const error of new Set(errors)) console.log('     ' + error);
  await context.close();
}
await browser.close();
const failed = results.filter(r => !r.ok || r.errors.length);
console.log(`\n${results.length - failed.length}/${results.length} clean`);
process.exitCode = failed.length ? 1 : 0;
