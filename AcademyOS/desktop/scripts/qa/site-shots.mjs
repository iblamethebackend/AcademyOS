// Screenshots public routes for visual review.
// Usage: node scripts/qa/site-shots.mjs [routes comma-separated] [sizes e.g. 1440x900,390x844] [themes light,dark] [--full]
// Writes test-results/site/<slug>-<w>-<theme>.png. BASE_URL defaults to http://127.0.0.1:3001.
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3001';
const out = 'test-results/site';
mkdirSync(out, {recursive: true});
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const full = !process.argv.includes('--viewport');
const routes = (args[0] || '/').split(',');
const sizes = (args[1] || '1440x900,390x844').split(',').map(s => s.split('x').map(Number));
const themes = (args[2] || 'light,dark').split(',');

const browser = await chromium.launch({channel: 'msedge'});
try {
  for (const theme of themes) for (const [width, height] of sizes) {
    const context = await browser.newContext({viewport: {width, height}, colorScheme: theme, reducedMotion: 'reduce'});
    await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
    const page = await context.newPage();
    page.on('pageerror', e => console.log('pageerror', e.message));
    for (const route of routes) {
      const slug = route === '/' ? 'home' : route.replace(/^\//, '').replace(/[/?=&#]/g, '_');
      try {
        await page.goto(base + route, {waitUntil: 'networkidle', timeout: 180000});
      } catch (e) { console.log('goto', route, e.message); }
      await page.waitForTimeout(500);
      // Trigger whileInView reveals before a full-page capture.
      if (full) {
        const h = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < h; y += 500) { await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(40); }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(300);
      }
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (extra > 0) console.log(`OVERFLOW ${route} ${width} ${theme}: ${extra}px`);
      await page.screenshot({path: `${out}/${slug}-${width}-${theme}.png`, fullPage: full});
      console.log('shot', slug, width, theme);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
