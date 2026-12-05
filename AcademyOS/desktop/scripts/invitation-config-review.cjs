const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const ts=require('typescript');
const source=ts.transpileModule(fs.readFileSync('src/features/people/lib/invitations.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function check(env){const context={exports:{},process:{env},URL};vm.runInNewContext(source,context);return context.exports;}
function rejected(env,code){assert.throws(()=>check(env).invitationSite(),error=>error.code===code);}
rejected({NODE_ENV:'production'},'INVITATION_APP_URL_MISSING');
for(const APP_URL of ['academy-os.live','"https://www.academy-os.live"','http://localhost:3000','https://user:secret@example.com','https://example.com/login','https://example.com?token=x'])rejected({NODE_ENV:'production',APP_URL},'INVITATION_APP_URL_INVALID');
assert.equal(check({NODE_ENV:'production',APP_URL:' https://www.academy-os.live/ '}).invitationSite(),'https://www.academy-os.live');
assert.equal(check({NODE_ENV:'development'}).invitationSite(),'http://localhost:3000');
assert.equal(check({NODE_ENV:'development',APP_URL:'http://127.0.0.1:3000'}).invitationSite(),'http://127.0.0.1:3000');
console.log('PASS: missing production URL, malformed URL, unsafe URL, whitespace handling and local development defaults.');
