// Public site check: visits every public route at desktop and phone widths and fails on a non-200 status,
// page errors, console errors (except the known signed-out 401 from /api/account/destination), horizontal
// overflow, or a navbar/footer/main link that does not resolve. Also checks the 404 page.
// Usage: node scripts/qa/site-check.mjs   (BASE_URL defaults to http://127.0.0.1:3001; ROUTES=/a,/b to narrow)
import {chromium} from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:3001';
const routes = process.env.ROUTES ? process.env.ROUTES.split(',') : [
  '/', '/pricing', '/how-it-works', '/faq', '/contact', '/about', '/tools/readiness-check', '/platform/school-report', '/platform/try-now',
  '/product/school', '/product/students', '/product/learning', '/product/operations', '/product/campus-life', '/product/community',
  '/workspaces/director', '/workspaces/teacher', '/workspaces/staff', '/workspaces/families', '/workspaces/students',
  '/blog', '/blog/launch-a-school', '/blog/campus-rollout', '/blog/invite-teachers', '/blog/department-handoffs', '/blog/academic-year',
  '/compare', '/compare/spreadsheets', '/compare/group-chats', '/compare/shared-drives', '/compare/separate-campus-tools', '/compare/rollout-options',
  '/legal', '/privacy', '/terms', '/refunds', '/delivery', '/dpa', '/dpdp', '/ai-transparency', '/soc2-readiness', '/security',
];
const viewports = [{name: 'desktop', width: 1440, height: 900}, {name: 'phone', width: 390, height: 844}];
const ignored = [/api\/account\/destination/, /status of 401/, /ERR_NETWORK_CHANGED/, /\[HMR\]/, /Fast Refresh/, /posthog/i, /Download the React DevTools/];
const failures = [];
let passes = 0;
const linkStatus = new Map();
const check = (ok, name, detail = '') => ok ? passes++ : failures.push(`${name}${detail ? ' :: ' + detail : ''}`);

const browser = await chromium.launch({channel: 'msedge'});
try {
  for (const vp of viewports) {
    const context = await browser.newContext({viewport: {width: vp.width, height: vp.height}});
    const page = await context.newPage();
    let errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !ignored.some(p => p.test(m.text() + ' ' + (m.location()?.url || '')))) errors.push('console: ' + m.text().slice(0, 200)); });
    for (const route of routes) {
      errors = [];
      const label = `${vp.name} ${route}`;
      const response = await page.goto(base + route, {waitUntil: 'networkidle', timeout: 240000}).catch(e => { failures.push(`${label} :: goto ${e.message}`); return null; });
      if (!response) continue;
      check(response.status() === 200, `${label}: HTTP 200`, String(response.status()));
      await page.waitForTimeout(400);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(extra <= 0, `${label}: no horizontal overflow`, `${extra}px`);
      check(await page.locator('.public-navbar').count() === 1, `${label}: navbar present`);
      check(await page.locator('footer.mh-footer').count() === 1, `${label}: site footer present`);
      check(await page.locator('main h1').count() >= 1, `${label}: page has an h1`);
      if (vp.name === 'desktop') {
        const hrefs = await page.$$eval('.public-navbar a[href^="/"], footer a[href^="/"], main a[href^="/"]', as => [...new Set(as.map(a => a.getAttribute('href')))]);
        for (const href of hrefs) {
          const path = href.split('#')[0] || '/';
          if (!linkStatus.has(path)) {
            const r = await context.request.get(base + path, {maxRedirects: 5, timeout: 240000}).catch(() => null);
            linkStatus.set(path, r ? r.status() : 0);
          }
          check(linkStatus.get(path) === 200, `${label}: link ${path} resolves`, String(linkStatus.get(path)));
        }
      }
      check(errors.length === 0, `${label}: no page or console errors`, errors.join(' | '));
      console.log(`${failures.length ? '…' : 'ok'} ${label}`);
    }
    // 404 page
    const missing = await page.goto(base + '/this-page-does-not-exist', {waitUntil: 'networkidle', timeout: 240000}).catch(() => null);
    check(missing?.status() === 404, `${vp.name}: unknown route returns 404`, String(missing?.status()));
    check(await page.getByRole('heading', {level: 1}).count() === 1, `${vp.name}: 404 page renders a heading`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${passes} checks passed, ${failures.length} failed`);
for (const f of failures) console.log('FAIL', f);
process.exit(failures.length ? 1 : 0);
