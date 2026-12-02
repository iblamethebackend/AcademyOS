// Signs a Playwright page into the live (Supabase-backed) dev server without touching the /login UI.
// Calls the same endpoint the login form uses from the page context, so the Supabase auth cookies
// are set same-origin, then follows /dashboard to the role destination.
// Usage: import {signIn} from './live-session.mjs'; const landed = await signIn(page, 'finance@qa.academyos.test');
export const liveBase = process.env.BASE_URL || 'http://127.0.0.1:3001';
export const qaPassword = process.env.QA_PASSWORD || 'AcademyOS-QA-2026!';

export async function signIn(page, email, {password = qaPassword, base = liveBase, attempts = 3} = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      // Serve a blank same-origin document from Playwright so the fetch below is same-origin
      // without depending on (or compiling) any app route such as /login.
      const blank = base + '/__qa-sign-in';
      await page.route(blank, route => route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>qa</title>'}));
      await page.goto(blank, {waitUntil: 'load', timeout: 30000});
      await page.unroute(blank);
      const result = await page.evaluate(async ({email, password}) => {
        const response = await fetch('/api/account/entry', {
          method: 'POST', headers: {'Content-Type': 'application/json'}, credentials: 'same-origin',
          body: JSON.stringify({action: 'sign-in', email, password}),
        });
        return {status: response.status, body: await response.json().catch(() => ({}))};
      }, {email, password});
      if (result.status !== 200) throw new Error(`sign-in ${email} -> ${result.status} ${result.body.error || ''}`);
      await page.goto(base + '/dashboard', {waitUntil: 'commit', timeout: 120000});
      await page.waitForURL(url => !url.pathname.startsWith('/dashboard') && !url.pathname.startsWith('/login'), {timeout: 120000});
      await page.waitForLoadState('load', {timeout: 120000});
      return new URL(page.url()).pathname;
    } catch (error) {
      if (attempt >= attempts) throw error;
      await page.waitForTimeout(1500);
    }
  }
}

export async function signOut(page, {base = liveBase} = {}) {
  await page.evaluate(async () => {
    await fetch('/api/account/entry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action: 'sign-out'})});
  }).catch(() => {});
  void base;
}

// Sets the macOS appearance before any page script runs (same key the AppearanceSwitch uses).
export async function useAppearance(context, theme) {
  await context.addInitScript(t => { try { localStorage.setItem('academyos.landing-theme', t); } catch {} }, theme);
}
