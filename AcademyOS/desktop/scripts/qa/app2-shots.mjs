// Signed-in workspace screenshots for the in-app redesign pass.
// Usage: node scripts/qa/app2-shots.mjs <role> <tag> [--sizes=1440x900,390x844] [--themes=light,dark] [--full] route1 route2 ...
// Writes test-results/app2/<tag>/<role>-<route>-<w>-<theme>.png and prints page errors + overflow.
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {signIn, liveBase as base} from './live-session.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.find(a => a.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=')[1];
const positional = args.filter(a => !a.startsWith('--'));
const [role, tag, ...routes] = positional;
const sizes = opt('sizes', '1440x900,390x844').split(',').map(s => s.split('x').map(Number));
const themes = opt('themes', 'light,dark').split(',');
const full = args.includes('--full');
const outDir = join('test-results', 'app2', tag);
mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
try {
  for (const theme of themes) {
    const context = await browser.newContext({viewport: {width: sizes[0][0], height: sizes[0][1]}, colorScheme: theme, deviceScaleFactor: 1});
    await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(`pageerror ${e.message.slice(0, 200)}`));
    page.on('console', m => { if (m.type() === 'error' && !/DevTools|HMR|status of 4\d\d/.test(m.text())) errors.push(`console ${m.text().slice(0, 200)}`); });
    const landed = await signIn(page, `${role}@qa.academyos.test`);
    for (const route of routes.length ? routes : [landed]) {
      for (const [width, height] of sizes) {
        await page.setViewportSize({width, height});
        try {
          await page.goto(base + route, {waitUntil: 'load', timeout: 120000});
          await page.waitForLoadState('networkidle', {timeout: 20000}).catch(() => {});
          await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {timeout: 12000}).catch(() => {});
          await page.waitForTimeout(700);
          const over = await page.evaluate(() => {
            const pane = document.querySelector('.app-content-scroll');
            const doc = document.documentElement;
            const out = [];
            if (doc.scrollWidth > innerWidth + 1) out.push(`doc ${doc.scrollWidth}>${innerWidth}`);
            if (pane && pane.scrollWidth > pane.clientWidth + 1) out.push(`pane ${pane.scrollWidth}>${pane.clientWidth}`);
            return out;
          });
          const name = `${role}-${route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '_') || 'home'}-${width}-${theme}.png`;
          if (full) {
            // Expand the inner scroll pane so a full-page shot captures everything.
            await page.evaluate(() => {
              const shell = document.querySelector('.app-shell');
              if (shell) { shell.style.height = 'auto'; shell.style.overflow = 'visible'; }
              for (const el of document.querySelectorAll('.mac-window, .app-workspace, .app-content-scroll')) { el.style.overflow = 'visible'; el.style.height = 'auto'; }
            });
          }
          await page.screenshot({path: join(outDir, name), fullPage: full});
          console.log(`${name}${over.length ? '  OVERFLOW ' + over.join(' ') : ''}`);
        } catch (e) { console.log(`FAIL ${route} ${width}: ${e.message.split('\n')[0]}`); }
      }
    }
    if (errors.length) console.log(`[${theme}] errors:\n  ` + [...new Set(errors)].join('\n  '));
    await context.close();
  }
} finally { await browser.close(); }
