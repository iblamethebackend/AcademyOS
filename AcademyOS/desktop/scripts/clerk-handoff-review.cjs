const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const {NextRequest, NextResponse} = require('next/server');
const {renderToStaticMarkup} = require('react-dom/server');
const {createElement} = require('react');

function load(path, dependencies = {}) {
  const {outputText} = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  vm.compileFunction(outputText, ['require', 'exports'], {filename: path})(
    name => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name), exports,
  );
  return exports;
}

const routeConstants = load('src/features/account/lib/clerk-account-routes.ts');
const {clerkAccount} = routeConstants;
const origin = 'https://academy.example.test';
let mode = 'connected';
let identity = {userId: null, sessionId: null};
let authenticationChecks = 0;
let middlewareCalls = 0;
let workspaceOpened = 0;
let workspaceCleared = 0;
let session = {status: 'revoked', userId: 'fixture-user'};
const clerkServer = {
  auth: async () => { authenticationChecks++; return identity; },
  clerkMiddleware: () => async () => { middlewareCalls++; return NextResponse.next(); },
  clerkClient: async () => ({
    sessions: {getSession: async () => session},
    users: {getUser: async () => ({
      primaryEmailAddressId: 'primary',
      emailAddresses: [{id: 'primary', emailAddress: 'fixture@example.test', verification: {status: 'verified'}}],
    })},
  }),
};
const dependencies = {
  '@clerk/nextjs/server': clerkServer,
  '@/lib/clerk-account': {clerkAccount, clerkAccountMode: () => mode, clerkAccountConfigured: () => true},
  '@/lib/clerk-account-routes': routeConstants,
  '@/lib/supabase/config': {liveSupabase: true},
  '@/lib/supabase/clerk-session': {
    clearClerkWorkspaceCookies: async () => { workspaceCleared++; },
    openClerkWorkspaceSession: async () => { workspaceOpened++; },
  },
};
const {default: Page} = load('src/app/auth/clerk/complete/page.tsx', {
  ...dependencies,
  'next/navigation': {
    notFound: () => { throw new Error('Not found'); },
    redirect: path => { throw new Error(path); },
  },
  '@/components/brand': {Brand: () => null},
  '@clerk/nextjs': {ClerkProvider: ({children}) => children},
  '@/components/clerk-account-screen': {},
  '@/components/clerk-recovery-sign-out': {ClerkRecoverySignOut: () => createElement('button', null, 'Sign out')},
  '@/components/clerk-workspace-handoff': {ClerkWorkspaceHandoff: () => createElement('div', null, 'Workspace handoff')},
  './handoff.css': {},
});
const {POST} = load('src/app/auth/clerk/session/route.ts', {
  ...dependencies,
  '@/lib/supabase/server': {serverSupabase: async () => ({})},
});
const {proxy} = load('src/proxy.ts', {
  ...dependencies,
  '@/lib/clerk-preview': {clerkPreview: {home: '/clerk-preview'}},
  '@/lib/signup-availability': {},
  '@/lib/supabase/session-activity': {},
});
const complete = (params = {}) => Page({searchParams: Promise.resolve(params)});
const request = (accept = 'application/json') => new NextRequest(origin + clerkAccount.session, {
  method: 'POST',
  headers: {accept, origin, host: 'academy.example.test'},
});

(async () => {
  const bypass = await proxy(new NextRequest(origin + clerkAccount.recover));
  assert.equal(bypass.headers.get('cache-control'), 'private, no-store');
  assert.equal(middlewareCalls, 0);
  await proxy(new NextRequest(origin + clerkAccount.complete));
  await proxy(new NextRequest(origin + clerkAccount.session + '?status=session-ended'));
  await proxy(new NextRequest(origin + clerkAccount.recover + '&status=unavailable'));
  assert.equal(middlewareCalls, 3, 'Only the recovery page skips Clerk middleware');

  const recovery = renderToStaticMarkup(await complete({status: routeConstants.clerkSessionEndedStatus}));
  assert.match(recovery, /We couldn’t finish signing you in/);
  assert.match(recovery, /<button>Sign out<\/button>/);
  assert.equal(authenticationChecks, 0, 'Recovery renders without attempting Clerk authentication');

  await assert.rejects(complete(), {message: clerkAccount.recover});
  const missing = await POST(request());
  assert.equal(missing.status, 200);
  assert.equal((await missing.json()).destination, clerkAccount.recover);
  const noScript = await POST(request('text/html'));
  assert.equal(noScript.status, 303);
  assert.equal(noScript.headers.get('location'), clerkAccount.recover);

  identity = {userId: 'fixture-user', sessionId: 'fixture-session'};
  const revoked = await POST(request());
  assert.equal((await revoked.json()).destination, clerkAccount.recover);
  assert.equal(workspaceCleared, 1);
  assert.equal(workspaceOpened, 0);
  session = {...session, status: 'active'};
  assert.match(renderToStaticMarkup(await complete()), /Workspace handoff/);
  const valid = await POST(request());
  assert.equal((await valid.json()).destination, '/dashboard');
  assert.equal(workspaceOpened, 1);

  mode = 'preview';
  identity = {userId: null, sessionId: null};
  await assert.rejects(complete(), {message: clerkAccount.signIn});
  console.log('PASS: terminal recovery, missing and revoked sessions, verified handoff, and preview routing.');
})().catch(error => { console.error(error); process.exitCode = 1; });
