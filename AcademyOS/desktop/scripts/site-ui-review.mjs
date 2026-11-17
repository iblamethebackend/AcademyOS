import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

// Run against a local preview built with NEXT_PUBLIC_SUPABASE_ENABLED=false.
// PLAYWRIGHT_MODULE can point to an existing Playwright installation.
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const ts=require('typescript');
const base=new URL(process.env.BASE_URL||'http://127.0.0.1:3000');
assert(['localhost','127.0.0.1','[::1]'].includes(base.hostname), 'BASE_URL must be a loopback preview, never a hosted site.');
assert(['http:','https:'].includes(base.protocol)&&base.pathname==='/'&&!base.search&&!base.hash, 'BASE_URL must be the local server origin.');

require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},
}).outputText,filename);
const {initialState}=require('../src/lib/model.ts');
const {workspacePages,workspaceHref}=require('../src/lib/workspace.ts');
const {featureGroups}=require('../src/components/landing/feature-catalog.ts');
const out=new URL('../test-results/',import.meta.url);
fs.mkdirSync(out,{recursive:true});
const artifact=name=>fileURLToPath(new URL(name,out));
const url=path=>new URL(path,base).href;
const checks=[],errors=[],unexpectedRequests=[];
let phase='Browser startup';
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));

// Demo-only checks should not need a backend or contact third-party services.
await context.route('**/*',async route=>{
  const requestUrl=new URL(route.request().url());
  if(requestUrl.protocol==='data:'||requestUrl.protocol==='blob:')return route.continue();
  if(requestUrl.origin!==base.origin||requestUrl.pathname.startsWith('/api/')||requestUrl.pathname.startsWith('/auth/')){
    unexpectedRequests.push(requestUrl.pathname);
    return route.abort('blockedbyclient');
  }
  return route.continue();
});

await context.addInitScript(state=>{
  // Fixtures belong to the app, never an embedded third-party component.
  if(window===window.top){
    sessionStorage.setItem('academyos.demo-session.v1',JSON.stringify({
      version:1,email:'ananya@greenfield.example',role:'school-admin',school:'greenfield',expiresAt:Date.now()+3600000,
    }));
    if(!localStorage.getItem('academyos.desktop.setup.v1')){
      localStorage.setItem('academyos.desktop.setup.v1',JSON.stringify(state));
    }
  }
  // Count executed callbacks, not requested callbacks. Sampling never polls RAF.
  window.__siteUiRafCount=0;
  const nativeRequest=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=callback=>nativeRequest(timestamp=>{
    window.__siteUiRafCount++;
    callback(timestamp);
  });
},initialState);

async function assertNoOverflow(label,{workspace=false,frame}={}){
  const surface=frame||page;
  const dimensions=await surface.evaluate(()=>({
    viewport:innerWidth,document:document.documentElement.scrollWidth,
    height:innerHeight,documentHeight:document.documentElement.scrollHeight,
  }));
  assert(dimensions.document<=dimensions.viewport+1, `${label}: horizontal document overflow ${JSON.stringify(dimensions)}`);
  if(workspace){
    assert(dimensions.documentHeight<=dimensions.height+1,`${label}: workspace escapes its viewport`);
    const content=await page.locator('.ws-page-content').evaluate(element=>({scroll:element.scrollWidth,width:element.clientWidth}));
    assert(content.scroll<=content.width+1,`${label}: horizontal workspace content overflow ${JSON.stringify(content)}`);
  }
}

async function readyWorkspace(section='overview'){
  await page.goto(url(workspaceHref(section)),{waitUntil:'domcontentloaded'});
  await page.locator('.ws-route-content h1').waitFor();
  await page.locator('.ws-section-loading,.ws-route-content>.loading').waitFor({state:'hidden'});
  assert.equal(new URL(page.url()).pathname,workspaceHref(section),'Workspace navigation unexpectedly redirected.');
}

async function readyPublic(){
  await page.goto(url('/'),{waitUntil:'domcontentloaded'});
  await page.locator('.lp-root #landing-main h1').waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('iframe[src*="forma-ai.html"]').count(),0,'The public page must use the native landing components.');
  await page.evaluate(()=>document.fonts.ready);
  return page;
}

async function settleMotion(surface){
  await surface.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter(animation=>animation.effect?.getTiming().iterations!==Infinity)
      .map(animation=>animation.finished.catch(()=>{})));
  });
}

async function idleRaf(surface,label){
  await settleMotion(surface);
  // Allow a resize/font-loading event to drain before taking an idle sample.
  await page.waitForTimeout(200);
  const before=await surface.evaluate(()=>window.__siteUiRafCount);
  await page.waitForTimeout(1000);
  const executed=await surface.evaluate(()=>window.__siteUiRafCount)-before;
  assert.equal(executed,0,`${label}: animation callbacks continue running while idle`);
  checks.push(`${label}: zero idle RAF callbacks`);
}

try{
  phase='Verify browser-local demo mode';
  await page.goto(url('/login'),{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'Welcome back.',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Fill demo account',exact:true}).count(),1,
    'This script needs a preview built or started with NEXT_PUBLIC_SUPABASE_ENABLED=false. No live account actions were attempted.');

  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:900});
    for(const section of workspacePages){
      phase=`Workspace ${section.id} at ${width}px`;
      await readyWorkspace(section.id);
      await assertNoOverflow(phase,{workspace:true});
      const current=page.locator('.ws-sidebar nav a[aria-current="page"]');
      assert.equal(await current.count(),1,`${phase}: exactly one section must be active`);
      assert.equal(await current.getAttribute('href'),workspaceHref(section.id),`${phase}: incorrect active navigation link`);
      assert.equal(await page.locator('.ws-sidebar nav a').count(),workspacePages.length);
      checks.push(phase);
    }
    if(width<=980){
      phase=`Mobile navigation at ${width}px`;
      const toggle=page.locator('.ws-navigation-toggle'),navigation=page.locator('#workspace-section-navigation');
      assert.equal(await navigation.isVisible(),false);
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
      assert.equal(await navigation.locator('a:visible').count(),workspacePages.length);
      await page.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      assert.equal(await navigation.isVisible(),false);
      assert.equal(await toggle.evaluate(element=>element===document.activeElement),true,'Escape must restore focus to navigation toggle.');
      await toggle.click();
      await navigation.getByRole('link',{name:'Overview',exact:true}).click();
      await page.waitForURL(url('/workspace'));
      await page.locator('.staff-overview').waitFor();
      assert.equal(await navigation.isVisible(),false,'Choosing a section must close the mobile menu.');
      checks.push(phase);
    }
  }
  console.log('PASS: ten workspace sections at four viewport widths, active navigation, mobile menu and Escape.');

  phase='Profile editing and modal recovery';
  await page.setViewportSize({width:1440,height:1000});
  await readyWorkspace('school');
  const newName='Greenfield Academy UI Review';
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('School display name',{exact:true}).fill(newName);
  await page.getByRole('button',{name:/^(Save changes|Save & complete step)$/}).click();
  await page.getByRole('button',{name:'Done',exact:true}).first().click();
  await page.locator('.school-profile-details').getByText(newName,{exact:true}).waitFor();
  await page.reload();
  await page.locator('.school-profile-details').getByText(newName,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  checks.push(phase);

  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:844});
    for(const route of ['/login','/signup','/signup/join','/register-school','/reset-password']){
      phase=`Auth ${route} at ${width}px`;
      await page.goto(url(route),{waitUntil:'domcontentloaded'});
      await page.locator('.login-introduction h2,.register-account-check h2').first().waitFor();
      await page.locator('.login-card').waitFor();
      await assertNoOverflow(phase);
      await settleMotion(page);
      const authLayout=await page.evaluate(()=>{
        const card=document.querySelector('.login-card').getBoundingClientRect();
        const footer=document.querySelector('.login-footer').getBoundingClientRect();
        const main=document.querySelector('.login-main').getBoundingClientRect();
        const shell=document.querySelector('.login-page').getBoundingClientRect();
        return {cardBottom:card.bottom,footerTop:footer.top,mainBottom:main.bottom,shellBottom:shell.bottom};
      });
      assert(authLayout.footerTop>=authLayout.cardBottom+8,`${phase}: footer overlaps the form ${JSON.stringify(authLayout)}`);
      assert(authLayout.mainBottom<=authLayout.shellBottom+1,`${phase}: the form is clipped by its page container`);
      checks.push(phase);
    }
  }
  console.log('PASS: profile save/reload, dialog close/reopen/Escape and responsive account pages.');

  for(const width of [1440,768,390,320]){
    phase=`Public landing at ${width}px`;
    await page.setViewportSize({width,height:900});
    await readyPublic();
    await assertNoOverflow(phase);
    const features=page.locator('#features');
    const tabs=features.getByRole('tablist',{name:'Feature categories'}).getByRole('tab'),count=await tabs.count();
    assert.equal(count,6);
    let moduleCount=0;
    for(let index=0;index<count;index++){
      const tab=tabs.nth(index);
      await tab.click();
      assert.equal(await tab.getAttribute('aria-selected'),'true');
      assert.equal(await features.getByRole('tabpanel').count(),1);
      const panel=features.locator('#'+await tab.getAttribute('aria-controls'));
      assert.equal(await panel.isVisible(),true);
      await panel.getByText(featureGroups[index].features[0].name,{exact:true}).waitFor();
      const moduleCards=panel.locator('details.lp-module');
      assert.equal(await moduleCards.count(),featureGroups[index].features.length);
      moduleCount+=await moduleCards.count();
      await assertNoOverflow(`${phase}, feature group ${index+1}`);
    }
    assert.equal(moduleCount,29,'All 29 feature modules must remain available.');
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await tabs.nth(1).getAttribute('aria-selected'),'true','Feature tabs must support arrow-key navigation.');
    await page.keyboard.press('Home');
    assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
    const search=features.getByRole('searchbox',{name:'Search all features',exact:true});
    await search.fill('transport');
    await features.getByText('Transport & pickup',{exact:true}).waitFor();
    assert.equal(await features.locator('details.lp-module').count(),1,'Search must include other categories.');
    await search.fill('');
    const menu=page.locator('.lp-menu-toggle');
    if(await menu.isVisible()){
      await menu.click();await page.waitForFunction(()=>document.querySelector('.lp-menu-toggle')?.getAttribute('aria-expanded')==='true');
      await page.locator('#lp-navigation').getByRole('link',{name:'What connects us',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.lp-menu-toggle')?.getAttribute('aria-expanded')==='false');
      await menu.click();await page.waitForFunction(()=>document.querySelector('.lp-menu-toggle')?.getAttribute('aria-expanded')==='true');
      await page.keyboard.press('Escape');await page.waitForFunction(()=>document.querySelector('.lp-menu-toggle')?.getAttribute('aria-expanded')==='false');
    }else assert.equal(await page.locator('#lp-navigation').isVisible(),true,'Desktop landing navigation must remain available.');
    checks.push(phase);
  }
  phase='Pill navigation active section';
  await page.setViewportSize({width:1440,height:900});await readyPublic();
  await page.locator('#lp-navigation').getByRole('link',{name:'What connects us',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#lp-navigation a[href="#features"]')?.getAttribute('aria-current')==='location');
  await page.locator('#getting-started').evaluate(element=>element.scrollIntoView({block:'start',behavior:'instant'}));
  await page.waitForFunction(()=>document.querySelector('#lp-navigation a[href="#getting-started"]')?.getAttribute('aria-current')==='location');
  assert.equal(await page.locator('#lp-navigation [aria-current="location"]').count(),1);
  checks.push(phase);
  phase='Public call-to-action navigation';
  await page.setViewportSize({width:1440,height:900});
  await readyPublic();
  await page.locator('.lp-hero-actions').getByRole('button',{name:'Register your school',exact:true}).click();
  await page.waitForURL(url('/register-school'));await page.locator('.login-card').waitFor();
  await readyPublic();
  await page.locator('.lp-header').getByRole('link',{name:'Sign in',exact:true}).click();
  await page.waitForURL(url('/login'));await page.locator('.login-card').waitFor();
  checks.push(phase);
  console.log('PASS: public landing responsiveness, all 29 modules, feature tabs, keyboard interaction and account links.');

  phase='Idle animation callbacks';
  await page.setViewportSize({width:1440,height:1000});
  await readyWorkspace();
  await idleRaf(page,'Workspace');
  await readyPublic();
  // The visible ThreeUI scene animates intentionally; its pause control must stop it.
  await page.getByRole('button',{name:'Turn animations off',exact:true}).click();
  await page.locator('.threeui-visual-renderer').waitFor({state:'detached'});
  await idleRaf(page,'Paused public landing');

  phase='Reduced motion';
  await page.emulateMedia({reducedMotion:'reduce'});
  await readyWorkspace();
  assert.equal(await page.locator('html').getAttribute('data-motion'),'reduced');
  await settleMotion(page);
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(animation=>animation.playState==='running').length),0,
    'Reduced-motion workspace must not run CSS or Web Animations.');
  await readyPublic();
  assert.equal(await page.locator('.lp-root').getAttribute('data-motion'),'off');
  await settleMotion(page);
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(animation=>animation.playState==='running').length),0,
    'Reduced-motion landing must not run CSS or Web Animations.');
  await idleRaf(page,'Reduced-motion public landing');
  checks.push(phase);

  assert.deepEqual(unexpectedRequests,[],'Demo UI attempted unexpected backend/external requests.');
  assert.deepEqual(errors,[],'Browser runtime errors occurred.');
  fs.writeFileSync(artifact('site-ui-report.json'),JSON.stringify({passed:true,checks,browserErrors:errors},null,2));
  console.log(`PASS: ${checks.length} site UI checks. No runtime errors or live account actions; paused and reduced-motion animation loops stop.`);
}catch(error){
  console.error(`FAILED: ${phase}`);
  await page.screenshot({path:artifact('site-ui-failure.png'),fullPage:true}).catch(()=>{});
  fs.writeFileSync(artifact('site-ui-report.json'),JSON.stringify({passed:false,phase,error:String(error),browserErrors:errors,unexpectedRequests},null,2));
  throw error;
}finally{
  await browser.close();
}
