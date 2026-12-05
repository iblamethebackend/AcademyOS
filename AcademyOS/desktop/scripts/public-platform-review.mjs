import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
}).outputText, filename);
const {marketingPages, products, guides, comparisons, trustPages} = require('../src/features/site/components/landing/marketing-catalog.ts');
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use a local AcademyOS server.');
const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge'});

try {
  const context = await browser.newContext({baseURL: base.origin, viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const allRoutes = ['/', '/platform/try-now', ...marketingPages.map(item => '/' + item.path)];
  assert.equal(new Set(allRoutes).size, allRoutes.length, 'Marketing routes must be unique.');
  const pending = [...allRoutes];
  async function checkRoutes() {
    while (pending.length) {
      const route = pending.shift();
      const response = await context.request.get(route, {timeout: 60000});
      assert.equal(response.status(), 200, route);
      const html = await response.text();
      assert.match(html, /<main[^>]+id="landing-main"/, route);
      assert.match(html, /<h1[\s>]/, route);
      await response.dispose();
    }
  }
  await Promise.all([checkRoutes(), checkRoutes()]);
  const missing = await context.request.get('/product/no-such-school-product');
  assert.equal(missing.status(), 404, 'Unknown public pages must return HTTP 404.');
  console.log(`PASS: ${allRoutes.length} public routes and the 404 response.`);

  async function open(path) {
    await page.goto(path, {waitUntil: 'domcontentloaded'});
    await page.locator('.lp-root[data-motion="off"] main h1').waitFor();
  }
  for (const [path, items] of [['/blog', guides], ['/compare', comparisons], ['/legal', trustPages]]) {
    await open(path);
    for (const item of items) {
      assert.equal(await page.locator(`main a[href="/${item.path}"]`).count(), 1, item.path);
    }
    const librarySearch = page.getByRole('searchbox');
    await librarySearch.fill('no matching handbook entry');
    await page.getByRole('button', {name: 'Clear search'}).click();
    await page.locator(`main a[href="/${items[0].path}"]`).click();
    await page.getByRole('heading', {level: 1, name: items[0].title, exact: true}).waitFor();
  }
  console.log('PASS: guide, comparison and trust indexes link to their detail pages.');

  await open('/pricing');
  await page.locator('summary').filter({hasText: 'Estimate a monthly or annual school budget'}).click();
  await page.getByRole('spinbutton', {name: /monthly quote/i}).fill('1200.50');
  await page.getByRole('button', {name: 'Annual', exact: true}).click();
  await page.locator('output').filter({hasText: /14,406/}).waitFor();
  await page.getByRole('slider', {name: /Campuses/}).press('ArrowRight');
  await page.getByRole('slider', {name: /Staff members/}).press('ArrowRight');
  await page.locator('.os-planner aside').getByText('Multi-campus rollout', {exact: true}).waitFor();
  await page.getByRole('link', {name: /Build my rollout report/}).click();
  await page.getByText(/Multi-campus rollout · 2 campuses · 13 staff members/).waitFor();
  await page.getByLabel('Owner email verified').check();
  await page.getByLabel('First teacher joined').check();
  await page.getByText('40%', {exact: true}).waitFor();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', {name: /Download report/}).click();
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), 'academyos-rollout-report.txt');
  const report = readFileSync(await download.path(), 'utf8');
  for (const expected of ['2 campuses · 13 staff members', 'Ready: 2 of 5', '[x] Owner email verified', '[ ] Campus roster reviewed', '[x] First teacher joined', '/blog/campus-rollout']) {
    assert(report.includes(expected), `Missing from downloaded report: ${expected}`);
  }
  console.log('PASS: pricing estimate, scope handoff, readiness score and downloaded checklist.');

  await open('/platform/try-now');
  await page.getByRole('combobox', {name: 'Rollout focus'}).selectOption({label: 'Campuses'});
  await page.getByRole('button', {name: /Check readiness/}).click();
  await page.getByText(/Your starting point · Campuses/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('focus'), 'Campuses');
  await open('/faq');
  const search = page.getByRole('searchbox', {name: 'Search questions'});
  await search.fill('subscription prices');
  const match = page.locator('main details summary');
  assert.equal(await match.count(), 1);
  await match.click();
  await page.locator('main details[open] p').waitFor();
  await search.fill('no matching handbook entry');
  await page.getByRole('button', {name: 'Clear filters'}).click();
  assert((await page.locator('main details').count()) > 1);
  console.log('PASS: readiness entry point, FAQ search, answer disclosure and filter reset.');

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({width, height: 800});
    await open('/');
    const toggle = page.getByRole('button', {name: 'Open navigation'});
    const compact = await toggle.isVisible();
    if (compact) await toggle.click();
    const nav = page.getByRole('navigation', {name: 'Main navigation'});
    const product = nav.getByRole('button', {name: 'Product'});
    await product.click();
    const link = nav.getByRole('link', {name: products[0].label, exact: true});
    const box = await link.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= width + 1, `Product link clipped at ${width}px`);
    await link.focus();
    await page.keyboard.press('Escape');
    assert.equal(await product.getAttribute('aria-expanded'), 'false');
    assert.equal(await product.evaluate(element => element === document.activeElement), true);
    if (compact) {
      await page.keyboard.press('Escape');
      await toggle.waitFor();
      await toggle.click();
    }
    await product.click();
    await link.click();
    await page.getByRole('heading', {name: products[0].title, level: 1, exact: true}).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Product detail overflows at ${width}px`);
  }
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.log('PASS: responsive menus, keyboard dismissal and product navigation at four viewport widths.');
} finally {
  await browser.close();
}
