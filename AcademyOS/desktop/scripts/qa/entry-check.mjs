// Account entry QA: sign in, sign up, join, school registration, invitations and book a demo.
// Runs against the local preview (NEXT_PUBLIC_SUPABASE_ENABLED=false) at 1440x900 and 390x844.
// Usage: node scripts/qa/entry-check.mjs   (BASE_URL defaults to http://127.0.0.1:3000)
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const viewports = [{width: 1440, height: 900}, {width: 390, height: 844}];
// Requests that need a connected backend. The UI must turn these into a clear message.
const expectedFailures = /\/api\/(demo-request|invitations\/accept|account\/invite|account\/entry|preregister)\b/;
const results = [];
let failures = 0;

function log(ok, name, detail = '') {
  results.push({ok, name});
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

function watch(page) {
  const problems = [];
  page.on('pageerror', error => problems.push(`pageerror ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const url = message.location()?.url || '';
    if (/Failed to load resource/.test(message.text()) && (expectedFailures.test(url) || page.__allow404)) return;
    problems.push(`console ${message.text().slice(0, 240)} @ ${url}`);
  });
  page.on('response', response => {
    if (response.status() >= 400 && !expectedFailures.test(response.url()) && !page.__allow404) problems.push(`http ${response.status()} ${response.url()}`);
  });
  return problems;
}

async function open(page, path) {
  const response = await page.goto(base + path, {waitUntil: 'load', timeout: 180000});
  // Wait for React to hydrate the window so clicks reach their handlers.
  await page.waitForFunction(() => {
    const control = document.querySelector('.mac-entry-window :is(button, input, a)');
    return !!control && Object.keys(control).some(key => key.startsWith('__reactProps'));
  }, null, {timeout: 120000}).catch(() => {});
  await page.waitForLoadState('networkidle', {timeout: 30000}).catch(() => {});
  return response;
}

async function noOverflow(page, label) {
  const {scrollWidth, innerWidth, windowRight} = await page.evaluate(() => {
    const win = document.querySelector('.mac-entry-window');
    return {scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, windowRight: win ? win.getBoundingClientRect().right : 0};
  });
  assert.ok(scrollWidth <= innerWidth + 1, `${label}: page scrolls horizontally (${scrollWidth} > ${innerWidth})`);
  assert.ok(windowRight <= innerWidth + 1, `${label}: window extends past the viewport (${windowRight})`);
}

function assertClean(problems, label) {
  const unique = [...new Set(problems)];
  problems.length = 0;
  assert.deepEqual(unique, [], `${label}: ${unique.join(' || ')}`);
}

async function run(viewport) {
  const tag = `${viewport.width}x${viewport.height}`;
  const browser = await chromium.launch({channel: 'msedge'});
  const context = await browser.newContext({viewport});
  let page, problems;
  // Each check gets a fresh tab in the same browser profile, so storage carries over
  // but one slow or crashed tab cannot fail the checks after it.
  async function check(name, fn) {
    page = await context.newPage();
    page.setDefaultTimeout(30000);
    problems = watch(page);
    try { await fn(); log(true, name); }
    catch (error) { log(false, name, String(error?.message || error).split('\n').slice(0, 3).join(' | ')); }
    finally { await page.close().catch(() => {}); }
  }

  // Every route renders a window, has no horizontal overflow and no errors.
  const routes = ['/login', '/signup', '/signup/join', '/signup/verified', '/register-school', '/invite/accept', '/invite/accept?code=x', '/book-a-demo'];
  for (const route of routes) {
    await check(`${tag} ${route} renders cleanly`, async () => {
      const response = await open(page, route);
      assert.equal(response?.status(), 200);
      await page.locator('.mac-entry-window').first().waitFor();
      await page.getByRole('group', {name: 'Window controls'}).first().waitFor();
      await noOverflow(page, route);
      assertClean(problems, route);
    });
  }

  await check(`${tag} local-only routes redirect`, async () => {
    await open(page, '/reset-password');
    assert.match(page.url(), /\/login$/);
    await open(page, '/dashboard');
    await page.waitForURL(/\/login/, {timeout: 60000});
    assertClean(problems, 'redirects');
  });

  await check(`${tag} Clerk catch-all routes 404 while Clerk is disabled`, async () => {
    for (const path of ['/login/sso-callback', '/signup/verify-email-address']) {
      const response = await page.request.get(base + path);
      assert.equal(response.status(), 404, path);
    }
  });

  // Sign in ------------------------------------------------------------------
  await check(`${tag} sign-in: password show/hide`, async () => {
    await open(page, '/login');
    const password = page.getByLabel('Password', {exact: true});
    await password.fill('secret123');
    assert.equal(await password.getAttribute('type'), 'password');
    await page.getByRole('button', {name: 'Show password'}).click();
    assert.equal(await password.getAttribute('type'), 'text');
    await page.getByRole('button', {name: 'Hide password'}).click();
    assert.equal(await password.getAttribute('type'), 'password');
  });

  await check(`${tag} sign-in: local preview explains failure and remember-me persists`, async () => {
    await open(page, '/login');
    await page.evaluate(() => localStorage.removeItem('academyos.remembered-sign-in-email'));
    await open(page, '/login');
    await page.getByLabel('Email', {exact: true}).fill('owner@school.edu');
    await page.getByLabel('Password', {exact: true}).fill('secret123');
    await page.getByRole('checkbox', {name: 'Remember me'}).check();
    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.getByRole('alert').filter({hasText: 'local preview'}).waitFor();
    await open(page, '/login');
    assert.equal(await page.getByLabel('Email', {exact: true}).inputValue(), 'owner@school.edu');
    assert.ok(await page.getByRole('checkbox', {name: 'Remember me'}).isChecked());
    await page.getByRole('checkbox', {name: 'Remember me'}).uncheck();
    assert.equal(await page.evaluate(() => localStorage.getItem('academyos.remembered-sign-in-email')), null);
    assertClean(problems, 'sign-in');
  });

  await check(`${tag} sign-in: password reset state`, async () => {
    await open(page, '/login');
    await page.getByRole('button', {name: 'Forgot password?'}).click();
    await page.getByRole('heading', {name: 'Reset your password'}).waitFor();
    assert.equal(await page.getByLabel('Password', {exact: true}).count(), 0);
    await page.getByLabel('Email', {exact: true}).fill('owner@school.edu');
    await page.getByRole('button', {name: 'Send reset link'}).click();
    await page.getByRole('alert').filter({hasText: 'Password reset emails need a connected account service'}).waitFor();
    await page.getByRole('button', {name: 'Back to sign in'}).click();
    await page.getByRole('heading', {name: 'Welcome back'}).waitFor();
    assertClean(problems, 'reset');
  });

  await check(`${tag} sign-in: help sheet, segmented control and window close`, async () => {
    await open(page, '/login');
    await page.getByRole('button', {name: 'Account help'}).click();
    const dialog = page.getByRole('dialog', {name: 'Account help'});
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'hidden'});
    await page.getByRole('navigation', {name: 'Account'}).getByRole('link', {name: 'Create account'}).click();
    await page.waitForURL(/\/signup$/);
    assert.equal(await page.getByRole('link', {name: 'Create account'}).getAttribute('aria-current'), 'page');
    await page.getByRole('button', {name: 'Close window and go to the home page'}).click();
    await page.waitForURL(url => new URL(url).pathname === '/');
    problems.length = 0; // The home page is outside this check.
  });

  // Create account (paused locally) -------------------------------------------
  await check(`${tag} sign-up: paused state and invite code failure`, async () => {
    await open(page, '/signup');
    await page.getByText('New account sign-ups are paused right now.').waitFor();
    assert.ok(await page.getByRole('button', {name: /^Continue/}).isDisabled());
    await page.getByLabel('Email', {exact: true}).fill('not-an-email');
    await page.getByLabel('Password', {exact: true}).focus();
    await page.getByText('Enter a valid email address.').waitFor();
    await page.getByLabel('Password', {exact: true}).fill('abc');
    await page.getByRole('meter', {name: 'Password strength'}).waitFor();
    await page.getByRole('button', {name: 'Have an invite code?'}).click();
    await page.getByLabel('School invite code').fill('ABC-123');
    await page.getByRole('button', {name: 'Use code'}).click();
    await page.getByRole('alert').filter({hasText: /unavailable|too many|try again/i}).waitFor();
    assert.ok(await page.getByRole('button', {name: 'Use code'}).isEnabled());
    assertClean(problems, 'sign-up');
  });

  await check(`${tag} sign-up: expired verification link`, async () => {
    await open(page, '/signup/verified');
    await page.getByRole('heading', {name: 'Verification link expired'}).waitFor();
    await page.getByRole('link', {name: 'Request a new link'}).click();
    await page.waitForURL(/verification=expired/);
    await page.getByText('That link has expired.').waitFor();
    assertClean(problems, 'verified');
  });

  // Join a school (invitation preview) ------------------------------------------
  await check(`${tag} join: invitation code states and account step`, async () => {
    await open(page, '/signup/join');
    const code = page.getByLabel('School invitation code');
    const next = page.getByRole('button', {name: /^Continue/});
    await next.click();
    await page.getByText('Enter the invitation code shared by your school.').waitFor();
    await code.fill('nope-1');
    await next.click();
    await page.getByText('We don’t recognise that code.').waitFor();
    await code.fill('GF-EXPIRED-26');
    await next.click();
    await page.getByText('This demo invitation has expired.').waitFor();
    await page.getByRole('button', {name: 'Use demo invitation'}).click();
    assert.equal(await code.inputValue(), 'GF-TEACHER-26');
    await next.click();
    await page.getByRole('heading', {name: 'Create your account'}).waitFor();
    await page.getByRole('button', {name: /Preview account creation/}).click();
    await page.getByText('Enter your full name.').waitFor();
    await page.getByText('Use at least 8 characters, including a letter and a number.').waitFor();
    await page.getByLabel('Full name').fill('Asha Rao');
    await page.getByLabel('Create password', {exact: true}).fill('teach2026');
    await page.getByLabel('Confirm password', {exact: true}).fill('teach2027');
    await page.getByRole('button', {name: 'Show passwords'}).click();
    assert.equal(await page.getByLabel('Create password', {exact: true}).getAttribute('type'), 'text');
    await page.getByRole('button', {name: /Preview account creation/}).click();
    await page.getByText('Your passwords must match.').waitFor();
    await page.getByLabel('Confirm password', {exact: true}).fill('teach2026');
    await page.getByRole('button', {name: /Preview account creation/}).click();
    await page.getByRole('heading', {name: 'You’re all set.'}).waitFor();
    await page.getByRole('button', {name: 'Try another invitation'}).click();
    await page.getByRole('heading', {name: 'Join your school'}).waitFor();
    await noOverflow(page, 'join');
    assertClean(problems, 'join');
  });

  // Register a school ----------------------------------------------------------
  const slug = `qa-${viewport.width}-${Date.now().toString(36)}`;
  async function registerTo(stepThreeSlug) {
    await open(page, '/register-school');
    await page.getByLabel('Your full name').fill('Ananya Sharma');
    await page.getByLabel('Work email address').fill(`owner+${viewport.width}@riverdale.example`);
    await page.getByLabel('Create password', {exact: true}).fill('school2026');
    await page.getByLabel('Confirm password', {exact: true}).fill('school2026');
    await page.getByRole('button', {name: /^Continue/}).click();
    await page.getByRole('heading', {name: 'Check your email'}).waitFor();
    await page.getByRole('button', {name: 'Use preview code'}).click();
    await page.getByRole('button', {name: /^Verify email/}).click();
    await page.getByRole('heading', {name: 'Tell us about your school'}).waitFor();
    await page.getByLabel('School name').fill('Riverdale Public School');
    await page.locator('#register-phone').fill('9876543210');
    await page.getByLabel('Main campus city').fill('Bengaluru');
    await page.getByLabel('School address').fill('12 Lake Road, Indiranagar, Bengaluru 560038, India');
    await page.locator('#register-slug').fill(stepThreeSlug);
    await page.getByRole('button', {name: /^Review details/}).click();
  }

  await check(`${tag} register: owner step validation and password show/hide`, async () => {
    await open(page, '/register-school');
    await page.getByRole('button', {name: /^Continue/}).click();
    for (const text of ['Enter your full name.', 'Enter a valid work email.', 'Use 8+ characters with a letter and a number.', 'Passwords must match.']) await page.getByText(text).waitFor();
    await page.getByLabel('Your full name').fill('A');
    await page.getByLabel('Work email address').fill('owner@');
    await page.getByLabel('Create password', {exact: true}).fill('letters');
    await page.getByLabel('Confirm password', {exact: true}).fill('different1');
    await page.getByRole('button', {name: /^Continue/}).click();
    for (const text of ['Enter your full name.', 'Enter a valid work email.', 'Use 8+ characters with a letter and a number.', 'Passwords must match.']) await page.getByText(text).waitFor();
    await page.getByRole('button', {name: 'Show create password'}).click();
    assert.equal(await page.getByLabel('Create password', {exact: true}).getAttribute('type'), 'text');
    await page.getByRole('button', {name: 'Hide create password'}).click();
    assert.equal(await page.getByLabel('Create password', {exact: true}).getAttribute('type'), 'password');
    await noOverflow(page, 'register owner errors');
    assertClean(problems, 'register owner');
  });

  await check(`${tag} register: verification and school step validation`, async () => {
    await open(page, '/register-school');
    await page.getByLabel('Your full name').fill('Ananya Sharma');
    await page.getByLabel('Work email address').fill('owner@riverdale.example');
    await page.getByLabel('Create password', {exact: true}).fill('school2026');
    await page.getByLabel('Confirm password', {exact: true}).fill('school2026');
    await page.getByRole('button', {name: /^Continue/}).click();
    await page.getByLabel('Six-digit verification code').fill('111111');
    await page.getByRole('button', {name: /^Verify email/}).click();
    await page.getByText('Enter the six-digit preview code shown below.').waitFor();
    await page.getByRole('button', {name: 'Request a new preview code'}).click();
    await page.getByLabel('Six-digit verification code').fill('246810');
    await page.getByRole('button', {name: /^Verify email/}).click();
    await page.getByRole('heading', {name: 'Tell us about your school'}).waitFor();
    await page.getByRole('button', {name: /^Review details/}).click();
    for (const text of ['Enter the school name using at least 3 characters.', 'Enter a valid school contact number.', 'Enter your campus city using at least 2 characters.', 'Enter your school address (5–500 characters).', 'Use 3–40 lowercase letters, numbers or single hyphens for the workspace address.']) await page.getByText(text).waitFor();
    await page.locator('#register-slug').fill('greenfield');
    await page.getByLabel('School name').fill('Riverdale Public School');
    await page.locator('#register-phone').fill('9876543210');
    await page.getByLabel('Main campus city').fill('Bengaluru');
    await page.getByLabel('School address').fill('12 Lake Road, Bengaluru 560038');
    await page.getByRole('button', {name: /^Review details/}).click();
    await page.getByText('This workspace address is already used. Choose another.').waitFor();
    await page.getByRole('button', {name: 'Back to email preview'}).click();
    await page.getByRole('heading', {name: 'Check your email'}).waitFor();
    await noOverflow(page, 'register school errors');
    assertClean(problems, 'register school step');
  });

  await check(`${tag} register: review, create workspace, land in the workspace and sign out`, async () => {
    await registerTo(slug);
    await page.getByRole('heading', {name: 'Review and create'}).waitFor();
    await page.getByText('12 Lake Road, Indiranagar, Bengaluru 560038, India').waitFor();
    await page.getByRole('button', {name: 'Edit school details'}).click();
    await page.getByRole('heading', {name: 'Tell us about your school'}).waitFor();
    await page.getByRole('button', {name: /^Review details/}).click();
    await noOverflow(page, 'review');
    await page.getByRole('button', {name: /^Create school workspace/}).click();
    await page.waitForURL(/\/(setup|workspace)/, {timeout: 60000});
    await page.waitForURL(/\/workspace/, {timeout: 60000});
    const sessionKey = 'academyos.demo-session.v1';
    assert.ok(await page.evaluate(key => !!(sessionStorage.getItem(key) || localStorage.getItem(key)), sessionKey), 'demo session saved');
    problems.length = 0; // Workspace pages are covered by their own checks.
    // The preview session lives in this tab, so sign out from the account menu here.
    await open(page, '/login');
    await page.getByRole('button', {name: 'Your account'}).click();
    await page.getByRole('button', {name: /Sign out/}).click();
    await page.waitForURL(/\/login/);
    await page.waitForFunction(key => !sessionStorage.getItem(key) && !localStorage.getItem(key), sessionKey);
    await page.goto(base + '/workspace');
    await page.waitForURL(/\/login/, {timeout: 60000});
    problems.length = 0;
  });

  await check(`${tag} register: duplicate workspace address is rejected`, async () => {
    await registerTo(slug);
    await page.getByText('This workspace address is already used. Choose another.').waitFor();
    assertClean(problems, 'duplicate');
  });

  // Invitations ------------------------------------------------------------------
  await check(`${tag} invitation: missing link and backend failure`, async () => {
    await open(page, '/invite/accept');
    await page.getByRole('heading', {name: 'Open your invitation link'}).waitFor();
    await open(page, '/invite/accept?invitation=demo-invitation');
    await page.getByRole('heading', {name: 'Your school is waiting'}).waitFor();
    await page.getByRole('button', {name: /^Continue with invitation/}).click();
    await page.getByRole('alert').filter({hasText: /try again/i}).waitFor();
    assert.ok(await page.getByRole('button', {name: /^Continue with invitation/}).isEnabled());
    await page.getByRole('switch', {name: 'Dark appearance'}).click();
    await page.waitForFunction(() => document.querySelector('.app-entry')?.getAttribute('data-theme') === 'dark');
    await page.getByRole('switch', {name: 'Dark appearance'}).click();
    await noOverflow(page, 'invitation');
    assertClean(problems, 'invitation');
  });

  // Book a demo ------------------------------------------------------------------
  await check(`${tag} book a demo: validation and unavailable backend`, async () => {
    await open(page, '/book-a-demo');
    const submit = page.getByRole('button', {name: /^Request a demo/});
    await submit.click();
    for (const id of ['#demo-name-error', '#demo-school-error', '#demo-email-error']) assert.notEqual((await page.locator(id).textContent())?.trim(), '', `${id} empty`);
    await page.getByLabel('Your name').fill('Ananya Sharma');
    await page.getByLabel('School name').fill('Riverdale Public School');
    await page.getByLabel('Work email').fill('ananya@');
    await submit.click();
    assert.notEqual((await page.locator('#demo-email-error').textContent())?.trim(), '');
    await page.getByLabel('Work email').fill('ananya@riverdale.example');
    await page.getByLabel(/What would you like to see/).fill('Admissions and fees');
    await submit.click();
    await page.getByRole('alert').filter({hasText: /temporarily unavailable/i}).waitFor();
    assert.ok(await submit.isEnabled());
    await noOverflow(page, 'book a demo');
    assertClean(problems, 'book a demo');
  });

  await browser.close();
}

for (const viewport of viewports) await run(viewport);
console.log(`\n${results.length - failures}/${results.length} checks passed`);
process.exitCode = failures ? 1 : 0;
