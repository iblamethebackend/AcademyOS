import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.BASE_URL || 'http://localhost:3000');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname), 'Use a local preview.');
fs.mkdirSync('test-results', {recursive: true});

const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', headless: true});
const context = await browser.newContext({viewport: {width: 1440, height: 850}, reducedMotion: 'no-preference'});
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const checks = [];

async function scrollTo(selector, inset = 105) {
  await page.locator(selector).first().evaluate((element, offset) => {
    window.scrollTo({top: window.scrollY + element.getBoundingClientRect().top - offset, behavior: 'instant'});
  }, inset);
}

async function fitsViewport(width) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(scrollWidth <= width + 1, 'Horizontal overflow at ' + width + 'px: ' + scrollWidth);
}

async function captureHero(name) {
  await scrollTo('.os-hero', 100);
  const hero = page.locator('.os-hero-copy.is-visible');
  await hero.waitFor();
  await hero.evaluate(element => Promise.all(element.getAnimations({subtree: true})
    .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
    .map(animation => animation.finished)));
  await page.screenshot({path: 'test-results/landing-motion-' + name + '.png'});
}

async function motionIsOff() {
  await page.locator('.lp-root[data-motion="off"]').waitFor();
  await page.waitForFunction(() => {
    const root = document.querySelector('.lp-root');
    return root && !root.getAnimations({subtree: true}).some(a => a.playState === 'running') &&
      [...root.querySelectorAll('[data-lp-reveal]')].every(e => getComputedStyle(e).opacity !== '0');
  });

}

try {
  const response = await page.goto(origin.href);
  assert.equal(response?.status(), 200, 'Homepage should load successfully.');
  await page.locator('.lp-root[data-reveals-ready="true"]').waitFor();

  const landscape = page.locator('.os-campus-landscape');
  await landscape.evaluate(image => image.decode());
  assert.equal(await landscape.evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.getByRole('link',{name:'Explore AcademyOS',exact:true}).click();
  const preview=page.getByRole('region',{name:'AcademyOS Director Workspace preview'});
  await preview.getByRole('button',{name:'North campus'}).click();
  assert.equal(await preview.locator('.lp-demo-metrics strong').first().textContent(),'126');
  await preview.getByText('Science lab review').waitFor();
  await preview.getByRole('checkbox').last().check();
  assert.equal(await preview.getByRole('progressbar').getAttribute('aria-valuenow'),'3');
  await preview.getByRole('tab',{name:'People'}).click();
  await preview.getByRole('searchbox').fill('Aditi');
  assert.equal(await preview.locator('.lp-demo-person').count(),1);
  await preview.getByRole('tab',{name:'People'}).press('ArrowRight');
  await preview.getByRole('button',{name:'Science',exact:true}).click();
  checks.push('Director workspace anchor, campus-specific metrics and agenda, administrative actions, directory and subjects');

  await page.getByRole('button',{name:'Campus directory'}).click();
  const campusMap = page.getByRole('region', {name:'Interactive campus map'});
  for (const building of ['Science block','Library','Arts studio','Sports ground','Main hall']) {
    const pin = campusMap.getByRole('button', {name:building,exact:true});
    await pin.focus();
    await pin.press('Enter');
    assert.equal(await pin.getAttribute('aria-pressed'),'true');
    await campusMap.getByRole('heading',{name:building,exact:true}).waitFor();
    assert(await campusMap.locator('.cm-people li').count() > 0);
  }
  checks.push('Campus buildings, staff, departments and keyboard selection');

  const departments=page.getByRole('group',{name:'Choose a department'});
  for(const button of await departments.getByRole('button').all()){
    await button.click();
    await page.locator('.os-department-directory article').getByRole('heading',{name:await button.textContent(),exact:true}).waitFor();
  }
  await page.getByRole('group', {name: 'School role'}).getByRole('button', {name: 'Teacher'}).click();
  assert.equal(await page.locator('.os-role-card a').getAttribute('href'), '/workspaces/teacher');
  await scrollTo('.os-orbit-picker');
  const orbitButtons = page.getByRole('group', {name: 'Explore a workspace'}).getByRole('button');
  const teacher = orbitButtons.filter({hasText: /Teacher/i});
  await teacher.focus();
  assert.equal(await teacher.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.os-orbit-info a').getAttribute('href'), '/workspaces/teacher');
  await scrollTo('.os-band');
  await page.waitForFunction(() => document.querySelector('.os-band-count strong').textContent === '24');
  checks.push('Department directory, role switcher, workspace focus and animated metric');

  const stages = page.getByRole('group', {name: 'Workflow stage'});
  await stages.getByRole('button', {name: /People/}).click();
  await stages.getByRole('button',{name:/People/,pressed:true}).waitFor();
  const storyTitle = await page.locator('.os-story-copy h2').textContent();
  await page.getByRole('button', {name: 'Next school story'}).click();
  assert.notEqual(await page.locator('.os-story-copy h2').textContent(), storyTitle);
  await page.getByRole('button', {name: 'Previous school story'}).click();
  assert.equal(await page.locator('.os-story-copy h2').textContent(), storyTitle);
  await page.getByRole('tab', {name: /Learning/}).click();
  await page.locator('.lp-module summary').first().click();
  assert.equal(await page.locator('.lp-module[open]').count(), 1);
  await page.getByRole('searchbox', {name: 'Search all features'}).fill('no-such-module-123');
  await page.locator('.lp-empty').getByRole('button', {name: 'Clear filters'}).click();
  await page.locator('.lp-journey-steps button').nth(1).click();
  assert.equal(await page.locator('.lp-step-card h3').textContent(), 'Built around your school');
  await page.locator('#pricing input[type="range"]').first().focus();
  await page.keyboard.press('ArrowRight');
  assert.match(await page.locator('.os-planner aside strong').textContent(), /Multi-campus/);
  await page.getByRole('searchbox', {name: 'Search questions'}).fill('department');
  await page.locator('#faq summary').first().click();
  assert.equal(await page.locator('#faq details[open]').count(), 1);
  await page.waitForFunction(() => !document.querySelector('.os-orbit-sphere canvas'));
  checks.push('Workflow examples, carousel, catalogue, setup steps, rollout and FAQ interactions');


  await scrollTo('#workspace');
  await page.locator('#workspace [data-lp-reveal].is-visible').first().waitFor();
  await page.getByRole('button', {name: 'Reduce motion', exact: true}).click();
  await motionIsOff();
  await page.getByRole('button', {name: 'Switch to dark theme'}).click();
  assert.equal(await page.locator('.lp-root').getAttribute('data-theme'), 'dark');
  await page.reload();
  await motionIsOff();
  assert.equal(await page.locator('.lp-root').getAttribute('data-theme'), 'dark');
  await page.getByRole('button', {name: 'Motion reduced'}).click();
  await page.getByRole('button', {name: 'Switch to light theme'}).click();
  checks.push('One-time section reveals, theme and motion preferences survive reload');

  await captureHero('desktop');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({width, height: 844});
    for (const section of ['.os-hero', '#platform-demo', '.os-orbit-picker', '.os-story', '#features', '#pricing', '.os-close']) {
      await scrollTo(section);
      await fitsViewport(width);
    }
    const toggle = page.getByRole('button', {name: 'Open navigation'});
    const mobileNav = await toggle.isVisible();
    if (mobileNav) await toggle.click();
    const nav = page.getByRole('navigation', {name: 'Main navigation'});
    const product = nav.getByRole('button', {name: 'Product'});
    await product.click();
    assert.equal(await product.getAttribute('aria-expanded'), 'true');
    await product.press('Escape');
    assert.equal(await product.getAttribute('aria-expanded'), 'false');
    if (mobileNav) await product.press('Escape');
    if (width === 390) await captureHero('mobile');
  }
  await page.emulateMedia({reducedMotion: 'reduce'});
  await motionIsOff();
  assert(await page.getByRole('button', {name: 'Motion reduced'}).isDisabled());
  checks.push('Mobile navigation, responsive layouts at 768/390/320px and native reduced motion');
  assert.deepEqual(errors, [], 'No browser runtime errors.');
  console.log(JSON.stringify({checks, errors}, null, 2));
} catch (error) {
  console.error(JSON.stringify({checks, errors, url:page.url()}, null, 2));
  throw error;
} finally {
  await browser.close();
}
