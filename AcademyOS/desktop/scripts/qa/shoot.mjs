// Screenshot routes for visual QA.
// Usage: node scripts/qa/shoot.mjs <outDir> <width>x<height> [theme] route1 route2 ...
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const [outDir, size = '1440x900', maybeTheme, ...rest] = process.argv.slice(2);
const theme = maybeTheme === 'dark' || maybeTheme === 'light' ? maybeTheme : undefined;
const routes = theme ? rest : [maybeTheme, ...rest].filter(Boolean);
const [width, height] = size.split('x').map(Number);
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
const context = await browser.newContext({viewport: {width, height}, colorScheme: theme || 'light', deviceScaleFactor: 1});
if (theme) await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(`${page.url()} :: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') errors.push(`${page.url()} :: console :: ${m.text().slice(0, 300)}`); });
for (const route of routes) {
  const name = route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '_') || 'home';
  try {
    const res = await page.goto(base + route, {waitUntil: 'networkidle', timeout: 120000});
    await page.waitForTimeout(900);
    await page.screenshot({path: join(outDir, `${name}.png`), fullPage: process.env.FULL === '1'});
    console.log(`${res?.status()} ${route} -> ${page.url().replace(base, '')}`);
  } catch (e) { console.log(`FAIL ${route}: ${e.message.split('\n')[0]}`); }
}
if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].join('\n'));
await browser.close();
