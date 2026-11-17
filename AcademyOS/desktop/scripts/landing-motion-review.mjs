import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:3000');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname), 'Use a local preview.');
fs.mkdirSync('test-results', {recursive: true});
const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', headless: true});
const errors = [];
const checks = [];
const context = await browser.newContext({viewport: {width: 1440, height: 1000}, reducedMotion: 'no-preference'});
await context.addInitScript(() => {
  window.__motionFrames = 0;
  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => request(time => {window.__motionFrames++; callback(time);});
});
const page = await context.newPage();
page.on('pageerror', error => errors.push(error.message));
const delay = ms => page.waitForTimeout(ms);
async function goTo(selector, offset = 130) {
  await page.locator(selector).evaluate((element, top) => window.scrollTo({top: element.getBoundingClientRect().top + window.scrollY - top, behavior: 'instant'}), offset);
  await delay(1300);
}
async function noOverflow(label) {
  const result = await page.evaluate(() => ({width: innerWidth, scroll: document.documentElement.scrollWidth}));
  assert(result.scroll <= result.width + 1, `${label}: horizontal overflow ${JSON.stringify(result)}`);
}
async function framesDuring(ms) {
  const start = await page.evaluate(() => window.__motionFrames);
  await delay(ms);
  return await page.evaluate(() => window.__motionFrames) - start;
}
try {
  await page.goto(origin.href);
  await page.waitForFunction(() => document.querySelector('.threeui-landing-visual')?.dataset.active === 'true' && document.querySelector('canvas'));
  await delay(1300);
  assert.equal(await page.locator('.lp-root').getAttribute('data-motion'), 'on');
  assert(await framesDuring(500) > 5, 'Visible ThreeUI canvas should be animating.');
  const art = page.locator('.lp-hero-art');
  const beforeTilt = await art.evaluate(element => getComputedStyle(element).transform);
  const box = await art.boundingBox();
  await page.mouse.move(box.x + box.width * .8, box.y + box.height * .2);
  await delay(700);
  assert.notEqual(await art.evaluate(element => getComputedStyle(element).transform), beforeTilt, 'Pointer should tilt the hero.');
  await page.getByRole('button', {name: 'Your people', exact: true}).click();
  assert.equal(await page.locator('.lp-connection-caption h2').textContent(), 'Good people. Great beginnings.');
  await page.screenshot({path: 'test-results/landing-motion-desktop.png'});
  checks.push('Visible ThreeUI motion, pointer depth, connection switch');

  await goTo('.lp-depth-wrap', 800);
  const entering = await page.locator('.lp-product-stage').evaluate(element => getComputedStyle(element).transform);
  await goTo('.lp-depth-wrap', 200);
  const settled = await page.locator('.lp-product-stage').evaluate(element => getComputedStyle(element).transform);
  assert.notEqual(entering, settled, 'Workspace must unfold with scrolling.');
  const preview = page.getByRole('region', {name: 'Interactive AcademyOS product preview'});
  await preview.getByRole('button', {name: 'North campus', exact: true}).click();
  assert.equal(await preview.locator('.lp-demo-metrics strong').first().textContent(), '126');
  const task = preview.getByRole('checkbox').last();
  await task.check();
  assert.equal(await preview.getByRole('progressbar').getAttribute('aria-valuenow'), '3');
  await preview.getByRole('tab', {name: 'People', exact: true}).click();
  await preview.locator('.lp-demo-person').first().waitFor();
  await preview.getByRole('tab', {name: 'People', exact: true}).press('ArrowRight');
  assert.equal(await preview.getByRole('tab', {name: 'Academic year', exact: true}).getAttribute('aria-selected'), 'true');
  await preview.getByRole('button', {name: 'Science', exact: true}).click();
  assert.equal(await preview.getByRole('button', {name: 'Science', exact: true}).getAttribute('aria-pressed'), 'true');
  checks.push('Scroll-driven workspace depth and interactive preview');

  await goTo('#features');
  await page.getByRole('tab', {name: /Learning/}).click();
  await delay(750);
  assert(await page.locator('.lp-module').count() > 0);
  await page.locator('.lp-module summary').first().click();
  assert.equal(await page.locator('.lp-module[open]').count(), 1);
  await page.getByRole('searchbox', {name: 'Search all features'}).fill('no-such-module-123');
  assert.equal(await page.locator('.lp-empty').count(), 1);
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await page.screenshot({path: 'test-results/landing-motion-catalog.png'});
  await goTo('#getting-started');
  await page.locator('.lp-journey-steps button').nth(1).click();
  assert.equal(await page.locator('.lp-step-card h3').textContent(), 'Built around your school');
  await goTo('.lp-faq-section');
  await page.locator('.lp-faq summary').first().click();
  assert.equal(await page.locator('.lp-faq[open]').count(), 1);
  await delay(1200);
  assert.equal(await page.locator('canvas').count(), 0, 'Offscreen WebGL should be disposed.');
  assert(await framesDuring(600) <= 2, 'No perpetual JS animation loop while canvas is offscreen.');
  checks.push('Catalog, journey and FAQ interactions; offscreen animation suspension');

  // A heading animates again after returning from another section.
  assert.equal(await page.locator('#workspace [data-lp-reveal="heading"]').getAttribute('class'), 'lp-section-heading');
  await page.locator('#workspace').evaluate(element => window.scrollTo({top: element.offsetTop - 100, behavior: 'instant'}));
  await page.waitForFunction(() => document.querySelector('#workspace .lp-section-heading')?.classList.contains('is-visible'));
  assert(await page.locator('#workspace .lp-title-line>span').first().evaluate(element => element.getAnimations().length) > 0);
  checks.push('Section entrances replay when revisited');

  await page.locator('.lp-footer-bottom button').click();
  assert.equal(await page.locator('.lp-root').getAttribute('data-motion'), 'off');
  await delay(200);
  assert.equal(await page.locator('canvas').count(), 0);
  assert.equal(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length), 0);
  assert.equal(await page.locator('[data-lp-reveal]').evaluateAll(elements => elements.filter(element => getComputedStyle(element).opacity === '0').length), 0, 'Paused content stays visible.');
  await page.getByRole('navigation', {name: 'Main navigation'}).getByRole('link', {name: 'What connects us'}).click();
  assert.equal(await page.locator('.lp-nav').getAttribute('data-indicator'), null, 'Paused navigation uses its current active link.');
  await page.getByRole('button', {name: 'Switch to dark theme'}).click();
  assert.equal(await page.locator('.lp-root').getAttribute('data-theme'), 'dark');
  checks.push('Pause immediately restores readable content; navigation and theme still work');

  await page.locator('.lp-footer-bottom button').click();
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({width, height: 900});
    await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
    await delay(1200);
    await noOverflow(`Hero ${width}`);
    for (const section of ['#workspace', '#features', '#getting-started', '.lp-faq-section', '.lp-closing']) {
      await goTo(section);
      await noOverflow(`${section} ${width}`);
    }
    if (width === 390) await page.screenshot({path: 'test-results/landing-motion-mobile.png'});
  }
  checks.push('Every section fits tablet and 390px/320px mobile viewports');

  await page.emulateMedia({reducedMotion: 'reduce'});
  await delay(250);
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  assert.equal(await page.locator('.lp-root').getAttribute('data-motion'), 'off');
  assert.equal(await page.locator('canvas').count(), 0);
  assert.equal(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length), 0);
  assert.equal(await page.locator('[data-lp-reveal]').evaluateAll(elements => elements.filter(element => getComputedStyle(element).opacity === '0').length), 0);
  checks.push('Live reduced-motion preference disables movement and keeps content visible');
  assert.deepEqual(errors, [], 'No browser runtime errors.');
  console.log(JSON.stringify({checks, errors}, null, 2));
} finally {
  await browser.close();
}
