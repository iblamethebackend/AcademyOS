// Live dashboards check: signs in as every seeded QA role on the live (Supabase-backed) dev server,
// visits every item in the dashboard's sidebar at desktop and mobile size and asserts:
//   no page errors, no unexpected console errors, no 5xx responses, no horizontal overflow,
//   and that the role lands on (and stays on) its own dashboard.
// Usage: BASE_URL=http://127.0.0.1:3001 node scripts/qa/live-dashboards-check.mjs [roleFilter...] [--workers=3] [--theme=dark] [--shots]
// Failure screenshots go to test-results/live/<role>/check-*.png
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import {signIn, liveBase as base, useAppearance} from './live-session.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.find(arg => arg.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=')[1];
const filters = args.filter(arg => !arg.startsWith('--'));
const workers = Number(option('workers', 3));
const theme = option('theme', 'light');
const allShots = args.includes('--shots');

const roles = [
  ['director', '/director'], ['principal', '/staff'], ['front-office', '/staff'], ['admissions', '/staff'], ['finance', '/staff'],
  ['hr', '/staff'], ['exams', '/staff'], ['library', '/staff'], ['labs', '/staff'], ['arts', '/staff'], ['sports', '/staff'],
  ['facilities', '/staff'], ['transport', '/staff'], ['medical', '/staff'], ['counsellor', '/staff'], ['safeguarding', '/staff'],
  ['it', '/staff'], ['hostel', '/staff'], ['canteen', '/staff'], ['store', '/staff'], ['alumni', '/staff'],
  ['communications', '/staff'], ['department', '/staff'], ['parent', '/family'], ['student', '/family'],
].map(([role, home]) => ({role, home, email: `${role}@qa.academyos.test`}))
  .filter(({role}) => !filters.length || filters.includes(role));

const viewports = [{name: 'desktop', width: 1440, height: 900}, {name: 'mobile', width: 390, height: 844}];
// Dev-only noise that isn't an application error.
const ignoredConsole = [/Download the React DevTools/i, /\[HMR\]/, /\[Fast Refresh\]/i, /Failed to load resource: the server responded with a status of 4\d\d/];

const browser = await chromium.launch({channel: 'msedge'});
const results = [];

async function settle(page) {
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  // Let client components finish their first data fetch / skeleton swap.
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {timeout: 15000}).catch(() => {});
  await page.waitForTimeout(400);
}

// A client-side redirect or refresh landing mid-navigation aborts page.goto; retry once before failing.
async function visit(page, url, timeout) {
  try { return await page.goto(url, {waitUntil: 'load', timeout}); }
  catch (error) {
    if (!/ERR_ABORTED|interrupted by another navigation/.test(error.message)) throw error;
    await page.waitForTimeout(1500);
    return page.goto(url, {waitUntil: 'load', timeout});
  }
}

async function overflow(page) {
  return page.evaluate(() => {
    const issues = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1) issues.push(`document ${doc.scrollWidth}px > ${window.innerWidth}px`);
    for (const pane of document.querySelectorAll('.app-content-scroll')) {
      if (pane.scrollWidth > pane.clientWidth + 1) {
        // Name the widest offender to make the failure actionable.
        let widest = null, right = pane.getBoundingClientRect().right;
        for (const el of pane.querySelectorAll('*')) {
          const box = el.getBoundingClientRect();
          if (box.width && box.right > right + 1) {
            if (getComputedStyle(el).position === 'fixed') continue;
            // Content inside its own scroll/clip container doesn't widen the pane.
            let clipped = false;
            for (let parent = el.parentElement; parent && parent !== pane; parent = parent.parentElement) {
              if (getComputedStyle(parent).overflowX !== 'visible') { clipped = true; break; }
            }
            if (clipped) continue;
            if (!widest || box.right > widest.right) widest = {right: box.right, name: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '')};
          }
        }
        issues.push(`content pane ${pane.scrollWidth}px > ${pane.clientWidth}px${widest ? ` (${widest.name})` : ''}`);
      }
    }
    return issues;
  });
}

async function navItems(page) {
  return page.$$eval('.app-sidebar nav a[href]', links => links.map(link => ({
    href: link.getAttribute('href'),
    label: (link.getAttribute('aria-label') || link.textContent || '').trim().replace(/\s+/g, ' '),
  })));
}

async function checkRole(account) {
  const failures = [], warnings = [];
  const outDir = `test-results/live/${account.role}`;
  mkdirSync(outDir, {recursive: true});
  let storageState;
  for (const viewport of viewports) {
    const context = await browser.newContext({viewport: {width: viewport.width, height: viewport.height}, storageState});
    await useAppearance(context, theme);
    const page = await context.newPage();
    let where = 'sign-in';
    const fail = message => failures.push(`[${viewport.name}] ${where}: ${message}`);
    page.on('pageerror', error => fail('page error ' + error.message.split('\n')[0].slice(0, 200)));
    page.on('console', async message => {
      if (message.type() !== 'error') return;
      let text = message.text();
      // React logs format strings ("... key, `%s` ..."); substitute the arguments so failures name the culprit.
      if (text.includes('%s')) {
        const values = await Promise.all(message.args().slice(1).map(arg => arg.jsonValue().catch(() => '?')));
        for (const value of values) text = text.replace('%s', String(value).trim().split('\n')[0].slice(0, 80));
      }
      if (!ignoredConsole.some(pattern => pattern.test(text))) fail('console error ' + text.split('\n')[0].slice(0, 200));
    });
    page.on('response', response => {
      const path = response.url().replace(base, '');
      if (response.status() >= 500) fail(`HTTP ${response.status()} ${response.request().method()} ${path.slice(0, 140)}`);
      else if (response.status() >= 400 && !path.startsWith('/__qa')) warnings.push(`[${viewport.name}] ${where}: HTTP ${response.status()} ${response.request().method()} ${path.slice(0, 140)}`);
    });
    const shot = async name => page.screenshot({path: `${outDir}/check-${viewport.name}-${theme}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`}).catch(() => {});
    try {
      if (!storageState) {
        const landed = await signIn(page, account.email);
        if (landed !== account.home && !landed.startsWith(account.home + '/')) fail(`landed on ${landed}, expected ${account.home}`);
        storageState = await context.storageState();
      } else {
        await visit(page, base + account.home, 120000);
      }
      where = account.home;
      await page.locator('.app-shell .app-content').first().waitFor({state: 'visible', timeout: 120000});
      await settle(page);
      const items = await navItems(page);
      if (!items.length) fail('no sidebar navigation items found');
      for (const item of [{href: account.home, label: 'home'}, ...items]) {
        where = item.label;
        const before = failures.length;
        if (item.href.startsWith('#')) {
          const found = await page.evaluate(id => {
            const target = document.getElementById(id);
            target?.scrollIntoView({block: 'start'});
            return !!target;
          }, item.href.slice(1));
          if (!found) fail(`anchor ${item.href} has no matching section`);
          await page.waitForTimeout(250);
        } else if (item.href.startsWith('/')) {
          const response = await visit(page, base + item.href, 180000);
          if (response && response.status() >= 400) fail(`document ${item.href} -> ${response.status()}`);
          const path = new URL(page.url()).pathname;
          if (path.startsWith('/login')) fail(`${item.href} redirected to ${path}`);
          await page.locator('.app-shell .app-content').first().waitFor({state: 'visible', timeout: 60000}).catch(() => fail('workspace content not visible'));
          await settle(page);
        } else continue;
        for (const issue of await overflow(page)) fail('horizontal overflow ' + issue);
        if (allShots || failures.length > before) await shot(item.label);
      }
    } catch (error) {
      fail('aborted ' + error.message.split('\n')[0].slice(0, 200));
      await shot('aborted');
    }
    await context.close();
  }
  return {account, failures: [...new Set(failures)], warnings: [...new Set(warnings)]};
}

const queue = [...roles];
await Promise.all(Array.from({length: Math.max(1, Math.min(workers, queue.length))}, async () => {
  for (let account = queue.shift(); account; account = queue.shift()) {
    const started = Date.now();
    const result = await checkRole(account);
    results.push(result);
    console.log(`${result.failures.length ? 'FAIL' : 'PASS'} ${account.role.padEnd(15)} ${((Date.now() - started) / 1000).toFixed(0)}s`);
    for (const failure of result.failures) console.log('   x ' + failure);
    for (const warning of result.warnings) console.log('   ! ' + warning);
  }
}));
await browser.close();
const failed = results.filter(result => result.failures.length);
console.log(`\n${results.length - failed.length}/${results.length} roles clean (${theme})${failed.length ? ' - failing: ' + failed.map(r => r.account.role).join(', ') : ''}`);
process.exitCode = failed.length ? 1 : 0;
