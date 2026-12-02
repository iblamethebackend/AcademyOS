// Homepage interaction check: clicks every navbar item, CTA, tab, switch and accordion on `/`
// at desktop and mobile widths, verifies every link resolves (HTTP 200), and fails on console errors,
// page errors or horizontal overflow.
// Usage: node scripts/qa/landing-check.mjs   (dev server on http://127.0.0.1:3000 or BASE_URL)
import {chromium, request} from 'playwright';
import {mkdirSync} from 'node:fs';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const shots = 'test-results/landing/check';
mkdirSync(shots, {recursive: true});
const failures = [];
const passes = [];
const ignoredConsole = [/ERR_NETWORK_CHANGED/, /\[HMR\]/, /Fast Refresh/, /posthog/i];

async function until(fn, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await fn().catch(() => false)) return true; await new Promise(r => setTimeout(r, 120)); }
  return false;
}
async function home(page) {
  await page.goto(base + '/', {waitUntil: 'domcontentloaded', timeout: 180000});
  await page.waitForSelector('html[data-landing-ready="true"]', {timeout: 120000});
  await page.waitForTimeout(600);
}
async function toTop(page) {
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await page.waitForTimeout(800);
}

function check(name, ok, detail = '') {
  (ok ? passes : failures).push(ok ? name : `${name}${detail ? ` :: ${detail}` : ''}`);
}

async function overflow(page, label) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${label}: no horizontal overflow`, extra <= 0, `${extra}px wider than viewport`);
}

async function scrollThrough(page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = await page.evaluate(() => Math.round(window.innerHeight * 0.6));
  for (let y = 0; y <= height; y += step) {
    await page.evaluate(v => window.scrollTo(0, v), y);
    await page.waitForTimeout(80);
  }
}

async function open(browser, {width, height, theme = 'light', label}) {
  const context = await browser.newContext({viewport: {width, height}, colorScheme: theme});
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); localStorage.removeItem('academyos.public-motion'); } catch {} }, theme);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (!ignoredConsole.some(pattern => pattern.test(text))) errors.push(`console: ${text.slice(0, 240)}`);
  });
  await home(page);
  return {context, page, errors, label};
}

async function desktop(browser, theme) {
  const label = `desktop ${theme}`;
  const {context, page, errors} = await open(browser, {width: 1440, height: 900, theme, label});
  const nav = page.locator('.public-navbar');
  await overflow(page, label);

  // Resources menu: click, keyboard and Escape.
  const resources = nav.getByRole('button', {name: 'Resources'});
  await resources.click();
  const menu = nav.getByRole('menu', {name: 'Resources'});
  await menu.waitFor();
  const items = await menu.getByRole('menuitem').count();
  check(`${label}: Resources menu opens with items`, items >= 8, `${items} items`);
  await page.screenshot({path: `${shots}/resources-${theme}.png`});
  await page.keyboard.press('Escape');
  await menu.waitFor({state: 'detached'});
  check(`${label}: Escape closes Resources and restores focus`, await resources.evaluate(el => el === document.activeElement));
  await page.keyboard.press('ArrowDown');
  await menu.waitFor();
  const focused = await until(() => page.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem'));
  check(`${label}: ArrowDown opens Resources and focuses the first item`, focused);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForURL(url => url.pathname !== '/', {timeout: 180000});
  check(`${label}: Resources item navigates`, new URL(page.url()).pathname === '/how-it-works', page.url());
  await home(page);

  // In-page navbar anchors.
  for (const [name, hash] of [['Product', '#product'], ['How it works', '#how-it-works']]) {
    await toTop(page);
    await nav.getByRole('link', {name, exact: true}).click();
    const reached = await until(() => page.evaluate(h => { const r = document.querySelector(h)?.getBoundingClientRect(); return location.hash === h && !!r && r.top < innerHeight && r.bottom > 0; }, hash), 6000);
    check(`${label}: navbar "${name}" scrolls to ${hash}`, reached, page.url());
  }
  await toTop(page);

  // Appearance switch in the navbar.
  const root = page.locator('.academy-home');
  const before = await root.getAttribute('data-theme');
  await nav.getByRole('switch', {name: 'Dark appearance'}).click();
  await page.waitForTimeout(900);
  const after = await root.getAttribute('data-theme');
  check(`${label}: navbar appearance switch toggles theme`, before !== after, `${before} -> ${after}`);
  await nav.getByRole('switch', {name: 'Dark appearance'}).click();
  await page.waitForTimeout(900);

  // Hero role switcher.
  const tabs = page.locator('.mh-switcher [role="tab"]');
  const tabCount = await tabs.count();
  for (let i = 0; i < tabCount; i++) {
    await tabs.nth(i).click();
    await page.waitForTimeout(450);
    const selected = await tabs.nth(i).getAttribute('aria-selected');
    const notice = await page.locator('.mh-notice-title').last().textContent();
    check(`${label}: hero role tab ${i + 1} selects`, selected === 'true', `${selected} / ${notice}`);
  }
  await tabs.first().click();
  await page.keyboard.press('ArrowRight');
  check(`${label}: hero tabs support arrow keys`, await until(async () => await tabs.nth(1).getAttribute('aria-selected') === 'true'));
  await page.screenshot({path: `${shots}/hero-${theme}.png`});

  // Marquee pause.
  const pause = page.locator('#solutions .mh-text-link');
  await pause.click();
  check(`${label}: role marquee pauses`, await page.locator('.mh-marquee').getAttribute('data-still') === 'true');
  await pause.click();

  // Dock magnification and selection.
  const dockItems = page.locator('.mh-dock .mh-dock-item');
  await dockItems.nth(6).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const box = await dockItems.nth(6).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  const grown = await dockItems.nth(6).boundingBox();
  check(`${label}: Dock magnifies on hover`, grown.width > box.width + 10, `${box.width} -> ${grown.width}`);
  await page.screenshot({path: `${shots}/dock-${theme}.png`});
  const dockCount = await dockItems.count();
  for (let i = 0; i < dockCount; i += 5) {
    await dockItems.nth(i).click();
    const name = await dockItems.nth(i).getAttribute('aria-label');
    const ok = await until(async () => (await page.locator('.mh-dock-card h3').allTextContents()).join('|') === name);
    check(`${label}: Dock item "${name}" shows its details`, ok && await dockItems.nth(i).getAttribute('aria-pressed') === 'true');
  }
  await page.mouse.move(5, 5);

  // Bento interactions.
  const roll = page.locator('.mh-roll-item');
  await roll.first().scrollIntoViewIfNeeded();
  const countBefore = await page.locator('.mh-roll-head span').textContent();
  await roll.first().click();
  check(`${label}: attendance toggles`, await until(async () => (await page.locator('.mh-roll-head span').textContent()) !== countBefore), countBefore);
  await roll.first().click();
  const publish = page.locator('.mh-report-publish input');
  await publish.scrollIntoViewIfNeeded();
  await publish.click();
  check(`${label}: report card publish switch`, await publish.isChecked());
  const campus = page.getByRole('radio', {name: 'Senior campus'});
  await campus.click();
  check(`${label}: campus menu updates stats`, await until(async () => (await page.locator('.mh-campus-stats dd').first().textContent())?.trim() === '376'));
  for (let i = 0; i < 2; i++) { await page.locator('.mh-request .mh-mini-btn:not([disabled])').first().click(); await page.waitForTimeout(450); }
  check(`${label}: approvals complete`, await until(() => page.locator('.mh-approvals-done').isVisible()));
  await page.getByRole('button', {name: 'Reset sample'}).click();
  check(`${label}: approvals reset`, await until(async () => (await page.locator('.mh-request').count()) === 2));

  // Setup Assistant.
  const stepTabs = page.locator('.mh-assistant-step');
  for (let i = 0; i < await stepTabs.count(); i++) {
    await stepTabs.nth(i).click();
    await page.waitForTimeout(1100);
    check(`${label}: setup step ${i + 1} selects`, await stepTabs.nth(i).getAttribute('aria-selected') === 'true');
  }
  await page.screenshot({path: `${shots}/steps-${theme}.png`});
  await page.locator('.mh-assistant-nav').getByRole('button', {name: 'Back'}).click();
  await page.waitForTimeout(1100);
  check(`${label}: setup Back button`, await stepTabs.nth(2).getAttribute('aria-selected') === 'true');
  await page.locator('.mh-assistant .mac-light--minimize').click();
  await page.waitForTimeout(500);
  check(`${label}: Setup Assistant minimise hides the step list`, await page.locator('.mh-assistant').getAttribute('data-compact') === 'true');
  await page.locator('.mh-assistant .mac-light--minimize').click();

  // Trust tabs.
  const trustTabs = page.locator('.mh-settings-item');
  for (let i = 0; i < await trustTabs.count(); i++) {
    await trustTabs.nth(i).click();
    await page.waitForTimeout(350);
    check(`${label}: security topic ${i + 1} selects`, await trustTabs.nth(i).getAttribute('aria-selected') === 'true');
  }

  // FAQ accordion.
  const questions = page.locator('.mh-faq-item button');
  for (let i = 0; i < await questions.count(); i++) {
    if (await questions.nth(i).getAttribute('aria-expanded') !== 'true') await questions.nth(i).click();
    await page.waitForTimeout(450);
    const expanded = await questions.nth(i).getAttribute('aria-expanded');
    const controls = await questions.nth(i).getAttribute('aria-controls');
    const answer = await until(() => page.evaluate(id => { const el = document.getElementById(id); return !!el && el.getBoundingClientRect().height > 0; }, controls));
    check(`${label}: FAQ ${i + 1} expands`, expanded === 'true' && answer);
  }
  await page.screenshot({path: `${shots}/faq-${theme}.png`});

  // Footer controls.
  const motion = page.locator('.mh-footer-motion');
  await motion.click();
  await page.waitForTimeout(300);
  check(`${label}: footer reduce-motion toggles`, await root.getAttribute('data-motion') === 'off');
  await motion.click();
  await page.waitForTimeout(300);
  check(`${label}: footer motion restores`, await root.getAttribute('data-motion') === 'on');

  await scrollThrough(page);
  await overflow(page, `${label} after scrolling`);

  // Primary CTAs navigate.
  for (const [name, path] of [['Get started', '/signup'], ['Book a demo', '/book-a-demo'], ['Log in', '/login']]) {
    await home(page);
    await nav.getByRole('link', {name, exact: true}).click();
    await page.waitForURL(url => url.pathname === path, {timeout: 120000}).catch(() => {});
    check(`${label}: navbar "${name}" goes to ${path}`, new URL(page.url()).pathname === path, page.url());
  }
  await home(page);
  await page.locator('.mh-hero-actions').first().getByRole('link', {name: 'Get started'}).click();
  await page.waitForURL(url => url.pathname === '/signup', {timeout: 120000}).catch(() => {});
  check(`${label}: hero "Get started" goes to /signup`, new URL(page.url()).pathname === '/signup', page.url());

  check(`${label}: no console or page errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

async function mobile(browser, theme) {
  const label = `mobile ${theme}`;
  const {context, page, errors} = await open(browser, {width: 390, height: 844, theme, label});
  await overflow(page, label);
  const toggle = page.getByRole('button', {name: 'Open menu'});
  await toggle.click();
  const sheet = page.locator('.pn-sheet');
  await sheet.waitFor();
  await page.waitForTimeout(400);
  check(`${label}: menu sheet opens`, await sheet.isVisible());
  const links = await sheet.locator('a').count();
  check(`${label}: menu sheet lists links and CTAs`, links >= 14, `${links} links`);
  for (const name of ['Log in', 'Book a demo', 'Get started']) check(`${label}: sheet has "${name}"`, await sheet.getByRole('link', {name, exact: true}).isVisible());
  await page.screenshot({path: `${shots}/mobile-menu-${theme}.png`});
  await page.keyboard.press('Escape');
  await sheet.waitFor({state: 'detached'});
  check(`${label}: Escape closes the sheet`, !(await sheet.count()));
  await toggle.click();
  await sheet.waitFor();
  await sheet.getByRole('link', {name: 'Product', exact: true}).click();
  check(`${label}: sheet link scrolls to #product`, await until(() => page.evaluate(() => location.hash === '#product' && Math.abs(document.querySelector('#product').getBoundingClientRect().top) < 200), 6000), page.url());
  check(`${label}: sheet closes after navigation`, !(await page.locator('.pn-sheet').count()));

  const tabs = page.locator('.mh-switcher [role="tab"]');
  await toTop(page);
  for (let i = 0; i < await tabs.count(); i++) {
    await tabs.nth(i).click();
    await page.waitForTimeout(300);
    check(`${label}: hero tab ${i + 1}`, await tabs.nth(i).getAttribute('aria-selected') === 'true');
  }
  const more = page.locator('.mh-launchpad-more');
  await more.scrollIntoViewIfNeeded();
  await more.click();
  await page.waitForTimeout(300);
  check(`${label}: launchpad shows all modules`, await page.locator('.mh-launchpad li').last().isVisible());
  await page.locator('.mh-launchpad-item').nth(20).click();
  await page.waitForTimeout(400);
  check(`${label}: launchpad item selects`, await page.locator('.mh-launchpad-item').nth(20).getAttribute('aria-pressed') === 'true');

  const stepTabs = page.locator('.mh-assistant-step');
  await stepTabs.nth(3).scrollIntoViewIfNeeded();
  await stepTabs.nth(3).click();
  await page.waitForTimeout(400);
  check(`${label}: setup step via tap`, await stepTabs.nth(3).getAttribute('aria-selected') === 'true');
  const faq = page.locator('.mh-faq-item button');
  await faq.nth(2).scrollIntoViewIfNeeded();
  await faq.nth(2).click();
  await page.waitForTimeout(400);
  check(`${label}: FAQ expands`, await faq.nth(2).getAttribute('aria-expanded') === 'true');

  await scrollThrough(page);
  await overflow(page, `${label} after scrolling`);
  check(`${label}: no console or page errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

async function linkStatuses(browser) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  await home(page);
  await page.locator('.public-navbar').getByRole('button', {name: 'Resources'}).click();
  await page.waitForTimeout(400);
  const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')))]);
  await context.close();
  const api = await request.newContext({baseURL: base});
  const paths = [...new Set(hrefs.filter(href => href.startsWith('/')).map(href => href.split('#')[0] || '/'))];
  for (const path of paths) {
    const response = await api.get(path, {timeout: 180000, maxRedirects: 0}).catch(error => ({status: () => error.message}));
    const status = response.status();
    check(`link ${path} resolves`, status === 200, String(status));
  }
  await api.dispose();
}

const browser = await chromium.launch({channel: 'msedge'});
try {
  await desktop(browser, 'light');
  await desktop(browser, 'dark');
  await mobile(browser, 'light');
  await mobile(browser, 'dark');
  await linkStatuses(browser);
} catch (error) {
  failures.push(`script error: ${error.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
console.log(`PASS ${passes.length}`);
if (failures.length) {
  console.log(`FAIL ${failures.length}\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All landing checks passed.');
