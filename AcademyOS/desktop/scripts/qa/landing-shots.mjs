// Full-page screenshots of a public route after scrolling through it, so in-view reveals have run.
// Usage: node scripts/qa/landing-shots.mjs [outDir] [route] [sizes...]
//   e.g. node scripts/qa/landing-shots.mjs test-results/landing/full / 1440x900 390x844
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const [outDir = 'test-results/landing/full', route = '/', ...sizeArgs] = process.argv.slice(2);
const sizes = sizeArgs.length ? sizeArgs : ['1440x900', '1024x768', '768x1024', '390x844'];
const themes = (process.env.THEMES || 'light,dark').split(',');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
const errors = [];
for (const theme of themes) for (const size of sizes) {
  const [width, height] = size.split('x').map(Number);
  const context = await browser.newContext({viewport: {width, height}, colorScheme: theme});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(`${size} ${theme} pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${size} ${theme} console: ${m.text().slice(0, 300)}`); });
  await page.goto(base + route, {waitUntil: 'domcontentloaded', timeout: 180000});
  await page.waitForSelector('html[data-landing-ready]', {timeout: 180000}).catch(() => {});
  await page.waitForTimeout(1500);
  const top = name => join(outDir, `${name}-${theme}-${size}.png`);
  await page.screenshot({path: top('fold')});
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += Math.round(height * 0.5)) {
    await page.evaluate(v => window.scrollTo(0, v), y);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
  await page.screenshot({path: top('full'), fullPage: true});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`${theme} ${size} saved${overflow > 0 ? ` OVERFLOW ${overflow}px` : ''}`);
  await context.close();
}
if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].join('\n'));
await browser.close();
