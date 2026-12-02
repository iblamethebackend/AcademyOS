// Registers a fresh local-preview school and leaves the page on /workspace.
// The demo session lives in sessionStorage, so keep using the same `page` afterwards.
// Usage: import {ownerSession} from './owner-session.mjs'; const school = await ownerSession(page);
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';

async function fill(page, label, value) {
  // Prefer the text box so labelled groups (e.g. the phone frame) are skipped.
  const field = page.getByRole('textbox', {name: label, exact: true}).or(page.getByLabel(label, {exact: true}).and(page.locator('input, textarea'))).first();
  await field.waitFor({state: 'visible', timeout: 20000});
  await field.fill(value);
}

async function submit(page, name) {
  // Primary action is the form's submit button; match by name, fall back to the submit type.
  const byName = page.getByRole('button', {name});
  if (await byName.count()) await byName.first().click();
  else await page.locator('form button[type="submit"]').first().click();
}

export async function ownerSession(page, {theme, attempts = 4} = {}) {
  if (theme) await page.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
  // The registration pages are under active development; a dev-server reload can reset the form mid-way, so retry.
  for (let attempt = 1; ; attempt++) {
    try { return await register(page); }
    catch (error) {
      if (attempt >= attempts) throw error;
      console.log(`  (registration attempt ${attempt} failed: ${error.message.split('\n')[0]}; retrying)`);
    }
  }
}

async function register(page) {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const school = {
    owner: 'Ananya Sharma',
    email: `owner-${stamp}@example.com`,
    password: 'Preview2026',
    name: 'Riverdale Public School',
    city: 'Bengaluru',
    phone: '9876543210',
    address: '12 MG Road, Bengaluru, Karnataka 560001, India',
    slug: `riverdale-${stamp}`.slice(0, 40),
  };
  await page.goto(base + '/register-school', {waitUntil: 'load', timeout: 180000});
  // Wait for hydration so the form submits through React rather than natively.
  await page.waitForFunction(() => { const form = document.querySelector('form'); return !!form && Object.keys(form).some(key => key.startsWith('__react')); }, null, {timeout: 90000});

  // Step 1: owner account.
  await fill(page, 'Your full name', school.owner);
  await fill(page, 'Work email address', school.email);
  await fill(page, 'Create password', school.password);
  await fill(page, 'Confirm password', school.password);
  await submit(page, /continue/i);

  // Step 2: preview verification code.
  await fill(page, 'Six-digit verification code', '246810');
  await submit(page, /verify/i);

  // Step 3: school details.
  await fill(page, 'School name', school.name);
  await fill(page, 'School contact number', school.phone);
  await fill(page, 'Main campus city', school.city);
  await fill(page, 'School address', school.address);
  await fill(page, 'Workspace address', school.slug);
  await submit(page, /review/i);

  // Step 4: review and create.
  await page.getByRole('button', {name: /create school workspace/i}).click({timeout: 30000});
  await page.waitForURL(/\/workspace(\/|$|\?)/, {timeout: 120000});
  await page.locator('.app-shell .app-page-header h1').first().waitFor({state: 'visible', timeout: 120000});
  return school;
}
