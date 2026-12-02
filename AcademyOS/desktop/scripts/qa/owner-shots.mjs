// Screenshots every owner workspace route after registering a fresh school.
// Usage: node scripts/qa/owner-shots.mjs [outDir] [WxH,...] [light|dark|both] [routes...]
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {ownerSession} from './owner-session.mjs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const [outDir = 'test-results/owner', sizes = '1440x900,1024x768,390x844', themes = 'both', ...custom] = process.argv.slice(2);
const routes = custom.length ? custom : ['/workspace', '/workspace/operations', '/workspace/staff-activity', '/workspace/school', '/workspace/campuses',
  '/workspace/academics', '/workspace/people', '/workspace/people?view=students', '/workspace/departments', '/workspace/branding', '/workspace/settings'];
const themeList = themes === 'both' ? ['light', 'dark'] : [themes];
mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
for (const size of sizes.split(',')) {
  const [width, height] = size.split('x').map(Number);
  const mobile = width < 768;
  const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`${page.url()} :: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${page.url()} :: console :: ${m.text().slice(0, 300)}`); });
  await ownerSession(page);
  if (process.env.SETUP) await (await import(process.env.SETUP)).default(page);
  for (const theme of themeList) {
    await page.evaluate(t => { localStorage.setItem('academyos.landing-theme', t); window.dispatchEvent(new Event('academyos-theme-change')); }, theme);
    for (const route of routes) {
      const name = (route.replace(/^\/workspace\/?/, '').replace(/[^a-z0-9]+/gi, '_') || 'overview') + `-${size}-${theme}.png`;
      for (let attempt = 0; ; attempt++) {
        try { await page.goto(base + route, {waitUntil: 'load', timeout: 180000}); break; }
        catch (error) { if (attempt >= 2) throw error; await page.waitForTimeout(3000); }
      }
      await page.locator('.app-page-header h1, .people-header h1, .dw-heading h1').first().waitFor({timeout: 60000}).catch(() => {});
      await page.waitForFunction(() => !document.querySelector('.workspace-inline-skeleton, .ws-section-loading, .workspace-loading-pending, .academic-skeleton, [aria-busy="true"]'), null, {timeout: 60000}).catch(() => {});
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(() => {
        const scroller = document.querySelector('.app-content-scroll');
        return {doc: document.documentElement.scrollWidth - innerWidth, pane: scroller ? scroller.scrollWidth - scroller.clientWidth : 0};
      });
      await page.screenshot({path: join(outDir, name), fullPage: false});
      if (process.env.FULL) {
        const height = await page.evaluate(() => document.querySelector('.app-content-scroll')?.scrollHeight || 0);
        await page.setViewportSize({width, height: Math.min(Math.max(height + 60, 600), 6000)});
        await page.waitForTimeout(300);
        await page.screenshot({path: join(outDir, name.replace('.png', '-full.png'))});
        await page.setViewportSize({width, height});
      }
      console.log(`${size} ${theme} ${route}${overflow.doc > 0 || overflow.pane > 0 ? ` OVERFLOW doc=${overflow.doc} pane=${overflow.pane}` : ''}`);
    }
  }
  if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].join('\n'));
  await context.close();
}
await browser.close();
