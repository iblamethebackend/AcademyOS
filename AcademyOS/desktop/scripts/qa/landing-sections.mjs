// Viewport screenshots of each homepage section (scrolled into view) for close visual review.
// Usage: node scripts/qa/landing-sections.mjs <outDir> <WxH> <light|dark>
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const [outDir = 'test-results/landing/sections', size = '1440x900', theme = 'light'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const sections = ['.mh-hero', '.mh-stage', '#solutions', '#product', '#features', '.mh-tile--reports', '.mh-tile--approvals', '#how-it-works', '#security', '#pricing', '#faq', '.mh-closing', '.mh-footer'];
mkdirSync(outDir, {recursive: true});
const browser = await chromium.launch({channel: 'msedge'});
const context = await browser.newContext({viewport: {width, height}, colorScheme: theme});
await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await page.goto(base + '/', {waitUntil: 'load', timeout: 120000});
await page.waitForTimeout(3000);
let i = 0;
for (const selector of sections) {
  const handle = page.locator(selector).first();
  if (!(await handle.count())) { console.log('missing', selector); continue; }
  await page.evaluate(sel => {
    const el = document.querySelector(sel);
    const y = el.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo(0, Math.max(0, y));
  }, selector);
  await page.waitForTimeout(1400);
  await page.screenshot({path: join(outDir, `${String(++i).padStart(2, '0')}-${selector.replace(/[^a-z0-9]+/gi, '')}-${theme}-${size}.png`)});
}
console.log('done', theme, size);
if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].join('\n'));
await browser.close();
