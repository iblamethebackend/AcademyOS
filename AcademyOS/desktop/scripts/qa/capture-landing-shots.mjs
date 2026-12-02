// Captures real AcademyOS role dashboards (the macOS window only, transparent corners)
// for the landing page hero. Re-run after dashboard changes:
//   node scripts/qa/capture-landing-shots.mjs
// Requires the dev server on http://127.0.0.1:3000 (or BASE_URL).
import {chromium} from 'playwright';
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const outDir = join(process.cwd(), 'public', 'images', 'landing', 'product');
const roles = ['director', 'principal', 'class-teacher', 'finance', 'guardian'];
mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({channel: 'msedge'});
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 2, colorScheme: theme});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  for (const role of roles) {
    await page.goto(`${base}/platform/preview/${role}`, {waitUntil: 'networkidle', timeout: 120000});
    await page.addStyleTag({content: 'html,body,.app-shell{background:transparent!important}*{caret-color:transparent!important;scrollbar-width:none!important}'});
    await page.mouse.move(0, 0);
    await page.waitForTimeout(1200);
    const png = await page.locator('.mac-window').first().screenshot({omitBackground: true, animations: 'disabled'});
    const file = join(outDir, `${role}-${theme}.webp`);
    await sharp(png).resize({width: 2400}).webp({quality: 80, alphaQuality: 90, effort: 6}).toFile(file);
    console.log('saved', file);
  }
  await context.close();
}
await browser.close();
