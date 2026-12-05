const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const ts = require('typescript');

function source(file, local = {}) {
  const fullPath = path.join(__dirname, '..', file);
  const compiled = ts.transpileModule(readFileSync(fullPath, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS,target: ts.ScriptTarget.ES2022},
  }).outputText;
  const output = {exports: {}};
  new Function('require', 'module', 'exports', compiled)(
    name => local[name] ?? require(name), output, output.exports,
  );
  return output.exports;
}

const routing = source('src/features/account/lib/account-routing.ts');
const onboarding = source('src/features/account/server/account-onboarding.ts', {
  'server-only': {}, '@/lib/account-routing': routing, '@/lib/workspace-roles': {schoolAdminRole:'School Admin'},
  './account-access': {}, './admin': {}, './family-access': {}, '@/lib/invite-code-format':{}, './invite-codes':{},
});

const workspace = {workspaceId:'test-school',school:'Test school',destination:'/teacher',role:'Teacher',kind:'staff'};
const invite = {id:'invite',school:'An inviting school',role:'Teacher',kind:'staff'};

test('verified entry uses a dashboard, picker, invite confirmation, or purpose in that order', () => {
  assert.equal(routing.accountRouting(false,[workspace],[invite]).kind,'sign-in');
  assert.equal(routing.accountRouting(true,[],[]).kind,'purpose');
  assert.deepEqual(routing.accountRouting(true,[],[invite]),{kind:'invitation',invites:[invite]});
  assert.deepEqual(routing.accountRouting(true,[workspace],[invite]),{kind:'workspace',option:workspace});
  assert.equal(routing.accountRouting(true,[workspace,{...workspace,role:'Director'}],[]).kind,'picker');
});

test('Google or email must own the current verified address', async () => {
  const user = {email:'Teacher@school.test',app_metadata:{provider:'email'}};
  assert.equal(onboarding.verifiedAccountEmail(user),undefined);
  assert.equal(onboarding.verifiedAccountEmail({...user,email_confirmed_at:'2026-11-26'}),'teacher@school.test');
  const google = {...user,email_confirmed_at:'2026-11-26',app_metadata:{provider:'google'}};
  assert.equal(onboarding.verifiedAccountEmail(google),undefined);
  assert.equal(onboarding.verifiedAccountEmail({...google,identities:[{
    provider:'google',identity_data:{email:user.email,email_verified:false},
  }]}),undefined);
  assert.equal(onboarding.verifiedAccountEmail({...google,identities:[{
    provider:'google',identity_data:{email:'other@school.test',email_verified:true},
  }]}),undefined);
  assert.equal(onboarding.verifiedAccountEmail({...google,identities:[{
    provider:'google',identity_data:{email:user.email,email_verified:true},
  }]}),'teacher@school.test');
  assert.deepEqual(await onboarding.getVerifiedAccountRoute(null,user),{kind:'sign-in'});
});

test('paused signup still admits a valid invite without creating an account or redeeming it', async () => {
  const invited = '7'.repeat(24);
  const cookie = {get:()=>({value:invited})};
  const names = [];
  const helpers = source('src/features/people/server/invite-codes.ts', {
    'server-only':{}, 'next/headers':{cookies:async()=>cookie}, './signup-source':{},
    '@/lib/invite-code-format':{inviteCodeValid:s=>s===invited,invitationTokenValid:s=>typeof s==='string'&&/^\d{24}$/.test(s)},
    '@/lib/invitations':{invitationIdValid:()=>false},
    './admin':{adminSupabase:()=>({rpc:async(name,args)=>{
      names.push(name);
      return {data:args.p_hash===helpers.hashInviteCode(invited),error:null};
    }})},
  });
  assert.equal(await helpers.publicOrInvitedSignup(false),true);
  assert.deepEqual(names,['academyos_invite_admission']);
  cookie.get=()=>({value:'8'.repeat(24)});
  assert.equal(await helpers.publicOrInvitedSignup(false),false);
  assert.equal(await helpers.publicOrInvitedSignup(true),true);
  assert.match(helpers.newInviteCode(),/^\d{24}$/);
});
