import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';

// Run against an isolated local preview with NEXT_PUBLIC_SUPABASE_ENABLED=false.
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const ts=require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},
}).outputText,filename);
const {initialState}=require('../src/features/school-setup/lib/model.ts');
const base=new URL(process.env.BASE_URL||'http://127.0.0.1:3215');
assert(['localhost','127.0.0.1','[::1]'].includes(base.hostname),'Use a local preview, never a hosted workspace.');
const fixture=structuredClone(initialState);
fixture.campuses=fixture.campuses.map(campus=>({...campus,address:'42 Lake Road, Bengaluru',inChargeId:'',staffIds:campus.id==='c1'?['m1']:[],studentIds:[]}));
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.route('**/*',route=>{
 const url=new URL(route.request().url());
 return url.origin===base.origin&&!url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/auth/')?route.continue():route.abort();
});
await page.addInitScript(state=>{
 sessionStorage.setItem('academyos.demo-session.v1',JSON.stringify({version:1,email:'ananya@greenfield.example',role:'school-admin',school:'greenfield',expiresAt:Date.now()+3600000}));
 if(!localStorage.getItem('academyos.desktop.setup.v1'))localStorage.setItem('academyos.desktop.setup.v1',JSON.stringify(state));
},fixture);
const dialog=page.locator('dialog.campus-editor');
const card=name=>page.locator('.campus-tile').filter({has:page.getByRole('heading',{name,exact:true})});
const main=card('Main campus');
const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('academyos.desktop.setup.v1')));
async function save(){await dialog.getByRole('button',{name:'Save campus',exact:true}).click();await dialog.waitFor({state:'hidden'})}
async function cancel(){await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'hidden'})}
async function open(){await main.getByRole('button',{name:'Edit Main campus',exact:true}).click();await dialog.waitFor()}
async function showsLeader(name){await main.locator('.campus-tile-lead').getByText(name,{exact:true}).waitFor();assert.equal(await main.getByRole('button',{name:'Assign in-charge',exact:true}).count(),0)}
try{
 await page.goto(new URL('/workspace/campuses',base).href);
 await main.getByRole('button',{name:'Assign in-charge',exact:true}).click();
 await dialog.waitFor();
 assert(await dialog.getByLabel('Campus in-charge',{exact:true}).evaluate(element=>element===document.activeElement),'Assign in-charge must focus the in-charge selector.');
 assert.equal(await dialog.getByLabel('Campus in-charge',{exact:true}).inputValue(),'','Staff mapping alone must not choose a leader.');
 const staff=dialog.getByRole('region',{name:'Campus staff mapping'});
 await staff.getByRole('button',{name:'Make Ananya Shah campus in-charge',exact:true}).click();
 assert.equal(await dialog.getByLabel('Campus in-charge',{exact:true}).inputValue(),'m1');
 await staff.getByText('In-charge',{exact:true}).waitFor();
 await save();await showsLeader('Ananya Shah');
 await page.reload();await showsLeader('Ananya Shah');
 assert.equal((await saved()).campuses[0].inChargeId,'m1');
 assert.equal((await saved()).campuses[1].inChargeId,'','Do not alter another campus.');
 await open();await dialog.getByLabel('Campus in-charge',{exact:true}).selectOption('m2');await cancel();await showsLeader('Ananya Shah');
 await open();await dialog.getByLabel('Campus in-charge',{exact:true}).selectOption('m2');await save();await showsLeader('Priya Menon');
 let state=await saved();assert(state.campuses[0].staffIds.includes('m2'));assert(state.campuses[0].staffIds.includes('m1'),'Changing leader must preserve existing staff.');
 await open();await dialog.getByLabel('Campus in-charge',{exact:true}).selectOption('__new_in_charge__');
 await dialog.getByLabel('In-charge full name',{exact:true}).fill('Riya Sharma');await dialog.getByLabel('In-charge email',{exact:true}).fill('riya-campus@example.com');
 await save();await showsLeader('Riya Sharma');await page.reload();await showsLeader('Riya Sharma');
 state=await saved();const person=state.members.find(member=>member.email==='riya-campus@example.com');assert(person);assert.equal(state.campuses[0].inChargeId,person.id);assert(state.campuses[0].staffIds.includes(person.id));
 await open();await dialog.getByLabel('Campus in-charge',{exact:true}).selectOption('');await save();await main.getByRole('button',{name:'Assign in-charge',exact:true}).waitFor();
 await page.reload();await main.getByRole('button',{name:'Assign in-charge',exact:true}).waitFor();assert.equal((await saved()).campuses[0].inChargeId,'','Explicitly clearing an assignment must stay cleared.');
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});await main.getByRole('button',{name:'Assign in-charge',exact:true}).click();await dialog.waitFor();
  assert(await dialog.getByLabel('Campus in-charge',{exact:true}).evaluate(element=>element===document.activeElement));
  const actions=staff.getByRole('button',{name:/Make .* campus in-charge/});assert.equal(await actions.count(),3);
  assert(await staff.evaluate(element=>element.scrollWidth<=element.clientWidth),'Roster must fit the viewport.');
  await actions.first().click();await cancel();await main.getByRole('button',{name:'Assign in-charge',exact:true}).waitFor();
 }
 await page.setViewportSize({width:1440,height:1000});await page.goto(new URL('/workspace/school',base).href);
 await main.getByRole('button',{name:'Assign in-charge',exact:true}).click();await dialog.waitFor();
 assert(await dialog.getByLabel('Campus in-charge',{exact:true}).evaluate(element=>element===document.activeElement),'School profile entry must focus the selector too.');await cancel();
 assert.deepEqual(errors,[]);
 console.log('PASS: direct in-charge focus, explicit roster assignment, card update, reload persistence, change/cancel/clear, new in-charge, campus isolation, school profile entry and 320/390px layout.');
}finally{await browser.close()}
