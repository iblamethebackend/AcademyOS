// Pre-hydration appearance check: blocks Next's JS chunks so only the inline theme script runs,
// then screenshots pages with a saved dark theme. Also reports hydration warnings with JS enabled.
// Usage: BASE_URL=http://127.0.0.1:3001 node scripts/qa/theme-flash.mjs /route ...
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/product/school'];
mkdirSync('test-results/theme-flash', {recursive: true});
const browser = await chromium.launch({channel: 'msedge'});
for (const hydrate of [false, true]) {
  const context = await browser.newContext({viewport: {width: 1280, height: 800}});
  await context.addInitScript(() => { try { localStorage.setItem('academyos.landing-theme', 'dark'); } catch {} });
  if (!hydrate) await context.route('**/_next/static/chunks/**', route => route.abort());
  const page = await context.newPage();
  const warnings = [];
  page.on('console', m => { if (m.type() === 'error' && /hydrat|did not match/i.test(m.text())) warnings.push(m.text().slice(0, 200)); });
  for (const route of routes) {
    await page.goto(base + route, {waitUntil: 'domcontentloaded', timeout: 240000});
    await page.waitForTimeout(hydrate ? 4000 : 800);
    const state = await page.evaluate(() => ({theme: document.documentElement.dataset.theme, pending: document.documentElement.classList.contains('theme-pending'), bg: getComputedStyle(document.body).backgroundColor}));
    const name = `${hydrate ? 'hydrated' : 'prehydration'}${route.replace(/\W+/g, '_')}`;
    await page.screenshot({path: `test-results/theme-flash/${name}.png`});
    console.log(name, JSON.stringify(state));
  }
  if (hydrate) console.log(warnings.length ? 'HYDRATION WARNINGS:\n' + warnings.join('\n') : 'no hydration warnings');
  await context.close();
}
await browser.close();
