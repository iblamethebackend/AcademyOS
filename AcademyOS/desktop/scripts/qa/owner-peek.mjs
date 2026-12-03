// Registers a local school and screenshots the given workspace routes. Usage: node scripts/qa/owner-peek.mjs /workspace/academics ...
import {chromium} from 'playwright';
import {ownerSession} from './owner-session.mjs';
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({channel: 'msedge'});
const page = await (await browser.newContext({viewport: {width: 1440, height: 900}})).newPage();
page.on('pageerror', e => console.log('pageerror', e.message.slice(0, 200)));
await ownerSession(page);
for (const route of process.argv.slice(2)) {
  await page.goto(base + route, {waitUntil: 'networkidle'});
  await page.waitForTimeout(1200);
  const name = route.replace(/\W+/g, '_');
  await page.screenshot({path: `test-results/final/${name}.png`, fullPage: true});
  console.log(route, '->', new URL(page.url()).pathname, '| buttons:', (await page.getByRole('button').allInnerTexts()).filter(Boolean).slice(0, 40).join(' | ').slice(0, 900));
}
await browser.close();
