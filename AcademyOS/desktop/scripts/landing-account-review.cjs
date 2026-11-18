const assert=require('node:assert/strict');
const {chromium}=require('Z:/Rainbow/node_modules/playwright');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const base=process.env.REVIEW_URL||'http://localhost:3002';
 for(const destination of ['/workspace','/teacher','/staff','/register-school',null]){
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  await page.route('**/api/account/destination',route=>route.fulfill({status:destination?200:401,json:destination?{destination}:{error:'Sign in to continue.'}}));
  await page.goto(base+'/');
  const header=page.locator('.lp-header-actions');
  if(destination){const label=destination==='/register-school'?'Continue setup':'Go to dashboard';const link=header.getByRole('link',{name:label,exact:true});await link.waitFor();assert.equal(await link.getAttribute('href'),destination);assert.equal(await page.getByRole('link',{name:'Sign in',exact:true}).count(),0);assert.equal(await page.getByRole('link',{name:'Register your school',exact:true}).count(),0);await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Open navigation'}).click();const mobile=page.locator('.lp-mobile-register');assert.equal(await mobile.getAttribute('href'),destination)}
  else{await header.getByRole('link',{name:'Sign in',exact:true}).waitFor();await header.getByRole('link',{name:'Register your school',exact:true}).waitFor()}
  await page.close();
 }
 console.log('PASS: signed-in owner, teacher, staff and setup links; guest buttons; mobile navigation; no registration/sign-in buttons for connected accounts.');
 }finally{await browser.close()}})().catch(error=>{console.error(error);process.exit(1)});
