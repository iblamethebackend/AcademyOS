const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,filename);
class MemoryStorage{
 constructor(){this.values=new Map()}
 getItem(key){return this.values.get(key)??null}
 setItem(key,value){this.values.set(key,String(value))}
 removeItem(key){this.values.delete(key)}
 clear(){this.values.clear()}
}
const local=new MemoryStorage(),session=new MemoryStorage();
global.localStorage=local;global.sessionStorage=session;global.window={localStorage:local,sessionStorage:session};
const {initialState}=require('../src/features/school-setup/lib/model.ts');
const {removeRetiredPreviewAccounts}=require('../src/features/account/lib/retired-preview-accounts.ts');
const {getDemoSession,startDemoSession,clearDemoSession,SESSION_KEY}=require('../src/features/account/lib/demo-auth.ts');
const {createSchoolPreview,registeredSetupKey}=require('../src/features/account/lib/school-registration.ts');
const emails=['ananya@greenfield.example','priya@greenfield.example'];
assert(initialState.members.every(member=>!emails.includes(member.email)));
const legacySession={version:1,email:emails[0],role:'school-admin',school:'greenfield',expiresAt:Date.now()+60000};
local.setItem(SESSION_KEY,JSON.stringify(legacySession));session.setItem(SESSION_KEY,JSON.stringify(legacySession));
const legacy=structuredClone(initialState);
legacy.members=[{id:'m1',name:'Ananya Shah',email:emails[0]},{id:'m2',name:'Priya Menon',email:emails[1]},{id:'keep',name:'Existing person',email:'existing@example.com'}];
legacy.campuses=[{id:'c1',name:'Main campus',staffIds:['m1','m2','keep'],studentIds:['s1'],inChargeId:'m2'},{id:'c2',name:'Second campus',staffIds:['keep'],inChargeId:'keep'}];
legacy.staffTasks=[{id:'remove',memberId:'m1'},{id:'keep-task',memberId:'keep'}];
legacy.activity=[{id:'remove',text:'School profile prepared by Ananya Shah'},{id:'keep-activity',text:'Updated school calendar'}];
local.setItem('academyos.desktop.setup.v1',JSON.stringify(legacy));
local.setItem('academyos.desktop.setup.v1:real-school',JSON.stringify(legacy));
local.setItem('unrelated-session','keep');
removeRetiredPreviewAccounts(local,session);
assert.equal(local.getItem(SESSION_KEY),null);assert.equal(session.getItem(SESSION_KEY),null);
const cleaned=JSON.parse(local.getItem('academyos.desktop.setup.v1'));
assert.deepEqual(cleaned.members.map(member=>member.id),['keep']);
assert.deepEqual(cleaned.campuses[0].staffIds,['keep']);assert.equal(cleaned.campuses[0].inChargeId,undefined);
assert.deepEqual(cleaned.campuses[0].studentIds,['s1']);assert.equal(cleaned.campuses[1].inChargeId,'keep');
assert.deepEqual(cleaned.staffTasks.map(task=>task.id),['keep-task']);assert.deepEqual(cleaned.activity.map(item=>item.id),['keep-activity']);
assert.equal(local.getItem('academyos.desktop.setup.v1:real-school'),JSON.stringify(legacy));assert.equal(local.getItem('unrelated-session'),'keep');
const firstClean=local.getItem('academyos.desktop.setup.v1');removeRetiredPreviewAccounts(local,session);assert.equal(local.getItem('academyos.desktop.setup.v1'),firstClean);

session.setItem(SESSION_KEY,JSON.stringify(legacySession));assert.equal(getDemoSession(),null);assert.equal(session.getItem(SESSION_KEY),null);
assert.throws(()=>startDemoSession(false),/Register a school preview/);
const owner=createSchoolPreview({ownerName:'Registered owner',email:'registered@example.test',name:'Registered school',slug:'registered-school',board:'CBSE',city:'Delhi',phone:'+91 9999732821',address:'10 School Road, Delhi, India'});
assert(startDemoSession(false,owner));assert.equal(getDemoSession().email,owner.email);
local.setItem(SESSION_KEY,JSON.stringify(legacySession));assert.equal(getDemoSession().source,'registration');assert.equal(local.getItem(SESSION_KEY),null);
const actualPreview=local.getItem(registeredSetupKey(owner.slug));removeRetiredPreviewAccounts(local,session);assert.equal(local.getItem(registeredSetupKey(owner.slug)),actualPreview);assert.equal(getDemoSession().email,owner.email);
clearDemoSession();assert.equal(getDemoSession(),null);
session.setItem(SESSION_KEY,'not-json');assert.equal(getDemoSession(),null);assert.equal(session.getItem(SESSION_KEY),null);
console.log('Passed: retired sessions rejected, both seeded identities removed, mapping cleanup, idempotence, real preview data preserved, registration handoff works.');
