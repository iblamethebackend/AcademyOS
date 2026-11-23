import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHmac, randomUUID} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';

const require = createRequire(import.meta.url);
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const fakeSecret = 'local-signup-review-fixture';
const users = new Map();
let serial = 111110;
const employeeEmail = 'employee@example.invalid';
const googleEmail = 'google@example.invalid';

await db.exec('create role anon; create role authenticated; create role service_role;');
await db.exec(`create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create table public.academyos_workspaces (
    id uuid primary key default gen_random_uuid(), owner_id uuid not null, slug text unique, school_name text,
    configuration jsonb, revision int default 1, created_at timestamptz default now(), updated_at timestamptz default now()
  );`);
for (const sql of ['account-signup-rate.sql', 'account-signup-verification.sql', 'invitations.sql']) {
  await db.exec(await readFile(new URL('../supabase/' + sql, import.meta.url), 'utf8'));
}

function json(response, data, status = 200) {
  response.writeHead(status, {'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01',
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, x-client-info, x-supabase-api-version, content-type'});
  response.end(JSON.stringify(data));
}

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const claims = {sub: user.id, session_id: randomUUID(), role: 'authenticated', exp, iat: exp - 3600};
  return {
    access_token: `${encode({alg: 'HS256', typ: 'JWT'})}.${encode(claims)}.dGVzdA`,
    refresh_token: randomUUID(), expires_in: 3600, token_type: 'bearer', user,
  };
}

// Mock only Supabase Auth and unrelated workspace data. Rate limits run against the real SQL.
const auth = createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') return json(response, {});
    const url = new URL(request.url, 'http://127.0.0.1');
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const eq = name => url.searchParams.get(name)?.replace(/^eq\./, '');
    switch (url.pathname) {
      case '/auth/v1/settings':
        return json(response, {disable_signup: false});
      case '/auth/v1/authorize': {
        const callback = new URL(url.searchParams.get('redirect_to'));
        assert.equal(callback.pathname, '/auth/callback');
        assert.equal(url.searchParams.get('provider'), 'google');
        callback.searchParams.set('code', 'google-fixture-code');
        response.writeHead(302, {location: callback.href}).end();
        return;
      }
      case '/auth/v1/admin/users': {
        if (users.has(body.email)) return json(response, {code: 'email_exists', msg: 'Already exists'}, 422);
        const user = {id: randomUUID(), email: body.email, aud: 'authenticated', user_metadata: {}, app_metadata: body.app_metadata ?? {},
          created_at: new Date().toISOString()};
        users.set(body.email, {user, mail: null});
        await db.query('insert into auth.users(id,email) values($1,$2)', [user.id, user.email]);
        return json(response, user);
      }
      case '/auth/v1/resend': {
        const account = users.get(body.email);
        const target = url.searchParams.get('redirect_to');
        assert(target?.endsWith('/auth/callback'));
        if (account && !account.user.email_confirmed_at) {
          account.mail = {code: String(++serial), link: target + '?token_hash=' + randomUUID() + '&type=signup'};
        }
        return json(response, {});
      }
      case '/auth/v1/verify': {
        const account = body.email ? users.get(body.email) : [...users.values()].find(value =>
          value.mail && new URL(value.mail.link).searchParams.get('token_hash') === body.token_hash);
        if (!account?.mail || (body.email && account.mail.code !== body.token)) {
          return json(response, {code: 'otp_expired', msg: 'Token invalid or expired'}, 403);
        }
        account.mail = null;
        account.user.email_confirmed_at = new Date().toISOString();
        await db.query('update auth.users set email_confirmed_at=now() where id=$1', [account.user.id]);
        return json(response, session(account.user));
      }
      case '/auth/v1/token': {
        assert.equal(url.searchParams.get('grant_type'), 'pkce');
        const user = {id: randomUUID(), email: googleEmail, aud: 'authenticated', user_metadata: {}, app_metadata: {provider: 'google'},
          email_confirmed_at: new Date().toISOString(), created_at: new Date().toISOString()};
        users.set(googleEmail, {user, mail: null});
        await db.query('insert into auth.users values($1,$2,now())', [user.id, googleEmail]);
        return json(response, session(user));
      }
      case '/auth/v1/user': {
        const payload = request.headers.authorization?.split('.')[1];
        const claims = payload && JSON.parse(Buffer.from(payload, 'base64url').toString());
        const account = [...users.values()].find(value => value.user.id === claims?.sub);
        return account ? json(response, account.user) : json(response, {code: 'session_not_found'}, 403);
      }
      case '/rest/v1/rpc/academyos_allow_account_signup': {
        const result = await db.query('select public.academyos_allow_account_signup($1) as result', [body.p_bucket]);
        return json(response, result.rows[0].result);
      }
      case '/rest/v1/rpc/academyos_signup_verification': {
        const result = await db.query('select public.academyos_signup_verification($1,$2,$3,$4,$5) as result',
          [body.p_action, body.p_email_bucket, body.p_ip_bucket, body.p_stamp, body.p_expiry_seconds]);
        return json(response, result.rows[0].result);
      }
      case '/rest/v1/rpc/academyos_check_session_activity':
        return json(response, {active: true});
      case '/rest/v1/academyos_workspaces': {
        if (request.method === 'POST') {
          if (body.slug === 'riverdale') return json(response, {code: '23505', message: 'Taken'}, 409);
          const result = await db.query(
            'insert into public.academyos_workspaces(owner_id,slug,school_name,configuration) values($1,$2,$3,$4) returning id',
            [body.owner_id, body.slug, body.school_name, body.configuration],
          );
          return json(response, result.rows[0], 201);
        }
        const ids = url.searchParams.get('id')?.match(/^in\.\(([^)]+)\)$/)?.[1]?.split(',');
        const result = await db.query(
          'select * from public.academyos_workspaces where ($1::uuid is null or owner_id=$1) and ($2::uuid[] is null or id=any($2)) and ($3::text is null or slug=$3)',
          [eq('owner_id'), ids ?? (eq('id') ? [eq('id')] : null), eq('slug')],
        );
        return json(response, request.headers.accept?.includes('vnd.pgrst.object') ? result.rows[0] : result.rows);
      }
      case '/rest/v1/academyos_invitations': {
        const result = await db.query(`select * from public.academyos_invitations
          where ($1::text is null or email=$1) and ($2::uuid is null or user_id=$2)
            and ($3::uuid is null or id=$3) and ($4::text is null or status=$4)
            and ($5::timestamptz is null or expires_at>$5)
          order by accepted_at desc limit $6`, [eq('email'), eq('user_id'), eq('id'),
          ['pending','accepted'].includes(eq('status')) ? eq('status') : null,
          url.searchParams.get('expires_at')?.replace(/^gt\./, ''), url.searchParams.get('limit') ?? 20]);
        return json(response, result.rows);
      }
      case '/rest/v1/rpc/academyos_accept_invitation': {
        const result = await db.query('select (public.academyos_accept_invitation($1,$2)).*', [body.p_invitation,body.p_user]);
        return json(response, result.rows[0]);
      }
      default:
        return json(response, []);
    }
  } catch (error) {
    console.error('Signup review fixture failed:', error.message);
    json(response, {message: 'Fixture error'}, 500);
  }
});

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}

const authPort = await listen(auth);
const portProbe = createServer();
const appPort = await listen(portProbe);
portProbe.close();
const base = 'http://localhost:' + appPort;
const nextEnv = new URL('../next-env.d.ts', import.meta.url);
const tsconfig = new URL('../tsconfig.json', import.meta.url);
const [previousNextEnv, previousTsconfig] = await Promise.all([readFile(nextEnv, 'utf8'), readFile(tsconfig, 'utf8')]);
const next = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--webpack',
  '--hostname', '127.0.0.1', '--port', String(appPort)], {
  env: {...process.env, ACADEMYOS_SIGNUP_REVIEW: '1', NEXT_PUBLIC_SUPABASE_ENABLED: 'true',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:' + authPort, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-review-key',
    SUPABASE_SERVICE_ROLE_KEY: fakeSecret, NEXT_PUBLIC_ACCOUNT_SIGNUP_ENABLED: 'true', NEXT_PUBLIC_SIGNUPS_PAUSED: 'false',
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: 'true', VERCEL: '0', NEXT_TELEMETRY_DISABLED: '1'},
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
});
let output = '';
next.stdout.on('data', chunk => { output = (output + chunk).slice(-6000); });
next.stderr.on('data', chunk => { output = (output + chunk).slice(-6000); });

async function waitForNext() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (next.exitCode !== null) break;
    try {
      const response = await fetch('http://127.0.0.1:' + appPort + '/signup', {signal: AbortSignal.timeout(60000)});
      assert.equal(response.status, 200);
      return;
    } catch (error) {
      if (error.code === 'ERR_ASSERTION') throw error;
      await delay(500);
    }
  }
  throw new Error('Signup review server did not start.');
}

const password = 'LocalReview2468';
const verificationInput = page => page.getByRole('textbox', {name: '6-digit verification code'});
async function startSignup(page, email, role = 'School') {
  await page.goto(base + '/signup');
  if (role !== 'School') {
    await page.locator('.signup-segment-label').getByText(role, {exact:true}).click();
    assert(await page.getByRole('radio', {name:role}).isChecked());
  }
  await page.getByLabel('Email', {exact: true}).fill(email);
  await page.getByLabel('Password', {exact: true}).fill(password);
  await page.getByLabel('Confirm password', {exact: true}).fill(password);
  await page.getByRole('button', {name: 'Sign up', exact: true}).click();
  await page.getByRole('heading', {name: 'Check your email'}).waitFor();
  assert(users.get(email)?.mail, 'Supabase was asked to send the confirmation');
}

async function paste(page, value) {
  await verificationInput(page).evaluate((input, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    input.dispatchEvent(new ClipboardEvent('paste', {bubbles: true, cancelable: true, clipboardData}));
  }, value);
}

let browser;
try {
  await waitForNext();
  browser = process.env.BROWSER_CHANNEL === 'webkit' ? await webkit.launch()
    : await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true});
  const first = await browser.newContext({viewport: {width: 1440, height: 900},
    reducedMotion: process.env.BROWSER_CHANNEL === 'webkit' ? 'reduce' : 'no-preference'});
  const signup = await first.newPage();
  const firstEmail = 'code@example.invalid';
  await startSignup(signup, firstEmail);
  const firstMessage = users.get(firstEmail).mail;
  await signup.getByRole('button', {name: /Resend in/}).waitFor();
  assert(await signup.getByRole('button', {name: /Resend in/}).isDisabled());
  const verificationPost = (page, data) => page.request.post(base + '/api/account/entry', {headers: {origin: base}, data});
  assert.equal((await verificationPost(signup, {action: 'resend-code'})).status(), 429);
  await signup.reload();
  await verificationInput(signup).waitFor();
  await signup.getByRole('button', {name: /Resend in/}).waitFor();
  const saved = await signup.evaluate(() => JSON.parse(sessionStorage.getItem('academyos.signup-verification')));
  assert.deepEqual(Object.keys(saved).sort(), ['email', 'resendAt', 'role']);
  assert.equal(saved.email, firstEmail);
  await signup.goto(base + '/dashboard', {waitUntil:'commit'}).catch(error => {
    if (!/interrupted by another navigation.*\/signup/.test(error.message)) throw error;
  });
  await signup.waitForURL('**/signup');
  assert.equal(await signup.getByText('Verify later', {exact: true}).count(), 0);
  await paste(signup, '999 999');
  await signup.getByText('That code isn’t right. Try again.').waitFor();
  assert.equal(await verificationInput(signup).inputValue(), '');
  for (let attempt = 2; attempt <= 5; attempt++) {
    const result = await verificationPost(signup, {action: 'verify-code', code: '999999'});
    assert.equal((await result.json()).code, attempt < 5 ? 'wrong-code' : 'locked');
  }
  assert.equal((await (await verificationPost(signup, {action: 'verify-code', code: firstMessage.code})).json()).code, 'locked');
  const emailBucket = email => createHmac('sha256', fakeSecret).update('academyos:signup-verification:email:' + email).digest('hex');
  await db.query("update public.academyos_signup_verification_limits set reserved_at = now() - interval '31 seconds' where bucket = $1",
    [emailBucket(firstEmail)]);
  await signup.clock.install();
  await signup.clock.fastForward(31000);
  await signup.getByRole('button', {name: 'Resend code', exact: true}).click();
  await signup.getByText('New code sent.').waitFor();
  const currentMessage = users.get(firstEmail).mail;
  assert.notEqual(currentMessage.code, firstMessage.code);
  await paste(signup, currentMessage.code.slice(0, 3) + ' ' + currentMessage.code.slice(3));
  await signup.getByRole('heading', {name: 'Email verified'}).waitFor();
  await signup.waitForURL('**/register-school');
  // Use a fresh page with real browser timers for Motion's registration transitions.
  const wizard = await first.newPage();
  wizard.on('pageerror', error => console.error('Registration page error:', error.message));
  await wizard.goto(base + '/register-school');
  await wizard.getByRole('heading', {name: 'Give your school a home.'}).waitFor();
  const geometry = await wizard.locator('.registration-mac').evaluate(node => {
    const bounds = node.getBoundingClientRect();
    const phone = node.querySelector('.registration-phone').getBoundingClientRect();
    const name = node.querySelector('#register-name').parentElement.getBoundingClientRect();
    return {width: bounds.width, centerGap: Math.abs((bounds.left + bounds.right) / 2 - document.documentElement.clientWidth / 2),
      nameHeight: name.height, phoneHeight: phone.height, rowGap: Math.abs(name.top - phone.top)};
  });
  assert(geometry.width <= 560 && geometry.centerGap <= 2 && geometry.rowGap <= 1);
  assert(Math.abs(geometry.phoneHeight - geometry.nameHeight) <= 1);
  await wizard.getByRole('button', {name: 'Review school details'}).click();
  assert.equal(await wizard.getByLabel('Your full name').evaluate(node => node === document.activeElement), true);
  await wizard.getByLabel('Your full name').fill('Casey Rao');
  await wizard.getByLabel('School name', {exact: true}).fill('Riverdale Public School');
  const phoneField = wizard.getByRole('textbox', {name: 'School contact number', exact: true});
  await phoneField.fill('9876543210');
  const country = wizard.getByRole('button', {name: /Country code, India/});
  await country.press('ArrowDown');
  await wizard.getByRole('combobox', {name: 'Search country code'}).press('Escape');
  assert.equal(await country.evaluate(node => node === document.activeElement), true);
  await wizard.getByLabel('Main campus city').fill('Pune');
  await wizard.getByLabel('School address', {exact: true}).fill('10 Example Road, Pune, Maharashtra, India');
  await wizard.getByLabel('Workspace address', {exact: true}).fill('riverdale');
  const board = wizard.getByRole('button', {name: /^Board \/ curriculum,/});
  await board.press('ArrowDown');
  const search = wizard.getByRole('combobox', {name: 'Search board / curriculum'});
  await search.fill('Central Board');
  await search.press('Enter');
  assert.equal(await board.evaluate(node => node === document.activeElement), true);
  await wizard.getByRole('button', {name: 'Review school details'}).click();
  await wizard.getByRole('heading', {name: 'Your next chapter is ready.'}).waitFor().catch(async error => {
    console.error('Registration state:', wizard.url(),
      await wizard.locator('[data-registration-step]').getAttribute('data-registration-step'),
      await wizard.locator('.registration-layout h1').allTextContents(),
      await wizard.locator('.registration-field-error').allTextContents());
    throw error;
  });
  await wizard.getByRole('button', {name: 'Create school workspace'}).click();
  const banner = wizard.locator('.registration-alert');
  await banner.waitFor();
  assert.match(await banner.textContent(), /already used|already taken|choose another/i);
  assert.equal(await banner.evaluate(node => node === document.activeElement), true);
  await wizard.getByRole('button', {name: 'Edit workspace address'}).click();
  const slug = wizard.getByLabel('Workspace address', {exact: true});
  await slug.waitFor();
  assert.equal(await slug.inputValue(), 'riverdale');
  await wizard.waitForFunction(() => document.activeElement?.id === 'register-slug');
  await slug.fill('riverdale-school');
  await wizard.getByRole('button', {name: 'Review school details'}).click();
  await wizard.getByRole('button', {name: 'Edit school details'}).click();
  await wizard.waitForFunction(() => document.activeElement?.id === 'register-name');
  assert.equal(await wizard.getByLabel('School name', {exact: true}).inputValue(), 'Riverdale Public School');
  await wizard.getByRole('button', {name: 'Review school details'}).click();
  await wizard.getByRole('button', {name: 'Create school workspace'}).click();
  await wizard.waitForURL('**/workspace');
  const schoolResult = await db.query("select * from public.academyos_workspaces where slug = 'riverdale-school'");
  assert.equal(schoolResult.rows[0].configuration.campuses[0].city, 'Pune');
  const spent = await first.newPage();
  await spent.goto(currentMessage.link);
  await spent.getByRole('heading', {name: 'Verification link expired'}).waitFor();
  await first.close();

  const second = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, reducedMotion: 'reduce'});
  const phone = await second.newPage();
  const secondEmail = 'link@example.invalid';
  await startSignup(phone, secondEmail);
  await db.query("update public.academyos_signup_verification_limits set sent_at = now() - interval '2 hours' where bucket = $1",
    [emailBucket(secondEmail)]);
  await paste(phone, '999 999');
  await phone.getByText('That code has expired. Request a new one.').waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await phone.getByRole('button', {name: 'Use a different email'}).click();
  await phone.getByRole('heading', {name: 'Create an account'}).waitFor();
  assert.equal(await phone.getByLabel('Email', {exact: true}).inputValue(), secondEmail);
  assert.equal(await phone.getByLabel('Password', {exact: true}).inputValue(), '');
  assert.equal(await phone.getByLabel('Confirm password', {exact: true}).inputValue(), '');
  assert.equal(await phone.getByRole('radio', {name: 'School'}).isChecked(), true);
  assert.equal(await phone.evaluate(() => sessionStorage.getItem('academyos.signup-verification')), null);
  const linkEmail = 'cross-tab@example.invalid';
  await startSignup(phone, linkEmail);
  const link = await second.newPage();
  await link.goto(users.get(linkEmail).mail.link, {waitUntil:'commit'});
  await link.getByRole('heading', {name: 'Email verified'}).waitFor();
  await link.waitForURL('**/register-school');
  await phone.waitForURL('**/register-school');
  await phone.getByRole('heading', {name: 'Give your school a home.'}).waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await phone.evaluate(() => sessionStorage.getItem('academyos.signup-verification')), null);
  assert.equal(await phone.evaluate(() => !!localStorage.getItem('academyos.signup-verification')), false);
  await second.close();

  const school = schoolResult.rows[0];
  async function prepareInvite(email) {
    const revision = (await db.query('select revision from public.academyos_workspaces where id=$1', [school.id])).rows[0].revision;
    return (await db.query('select (public.academyos_prepare_invitation($1,$2,$3,$4,$5)).id as id',
      [school.owner_id, school.id, revision, {id: randomUUID(), name: 'Test Employee', email, role: 'Teacher', departmentId: ''}, []])).rows[0].id;
  }
  const employeeInvite = await prepareInvite(employeeEmail);
  const employee = await browser.newPage();
  await startSignup(employee, employeeEmail, 'Employee');
  await employee.reload();
  await employee.waitForFunction(() => document.activeElement?.id === 'signup-verification-code');
  await verificationInput(employee).pressSequentially(users.get(employeeEmail).mail.code);
  await employee.waitForURL('**/teacher');
  await employee.close();
  const employeeStatus = await db.query('select status from public.academyos_invitations where id=$1', [employeeInvite]);
  assert.equal(employeeStatus.rows[0].status, 'accepted');

  const googleInvite = await prepareInvite(googleEmail);
  const google = await browser.newPage();
  await google.goto(base + '/login');
  await google.getByRole('button', {name: 'Continue with Google'}).click();
  await google.waitForURL('**/signup/join');
  await google.getByRole('heading', {name: 'Join your school'}).waitFor();
  const code = google.getByRole('textbox', {name: 'School invitation code'});
  await code.fill(employeeInvite);
  await google.getByRole('button', {name: 'Join school'}).click();
  await google.getByText('Use an active invitation code issued to your verified email address.').waitFor();
  await code.fill(googleInvite);
  await google.getByRole('button', {name: 'Join school'}).click();
  await google.waitForURL('**/teacher');
  await google.close();
  console.log('Signup verification, school registration, employee matching, and Google invitation-code checks passed.');
} catch (error) {
  console.error(output);
  throw error;
} finally {
  await browser?.close();
  if (next.pid && next.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill.exe', ['/pid', String(next.pid), '/t', '/f'], {stdio: 'ignore', windowsHide: true}); }
      catch { next.kill(); }
    } else next.kill();
  }
  auth.closeAllConnections();
  auth.close();
  await db.close();
  // Next may add its generated test route types. Preserve the main dev server's files.
  const [currentNextEnv, currentTsconfig] = await Promise.all([readFile(nextEnv, 'utf8'), readFile(tsconfig, 'utf8')]);
  if (currentNextEnv.includes('.next/signup-review/')) await writeFile(nextEnv, previousNextEnv);
  const config = JSON.parse(currentTsconfig);
  config.include = config.include.filter(path => !path.startsWith('.next/signup-review/'));
  if (JSON.stringify(config) === JSON.stringify(JSON.parse(previousTsconfig)) && currentTsconfig !== previousTsconfig) {
    await writeFile(tsconfig, previousTsconfig);
  }
}
