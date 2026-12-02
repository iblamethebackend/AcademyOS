// Opens the compact sidebar drawer and captures it. Usage: node scripts/qa/drawer.mjs <route> <out.png> [theme]
import {chromium} from 'playwright';
const [route, out, theme = 'light'] = process.argv.slice(2);
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({channel: 'msedge'});
const context = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, deviceScaleFactor: 1});
await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
const page = await context.newPage();
await page.goto(base + route, {waitUntil: 'networkidle'});
await page.getByRole('button', {name: 'Open sidebar'}).click();
await page.waitForTimeout(500);
await page.screenshot({path: out});
console.log('drawer visible:', await page.locator('.app-sidebar').isVisible());
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
console.log('drawer after Escape:', await page.locator('.app-sidebar').isVisible());
await browser.close();
