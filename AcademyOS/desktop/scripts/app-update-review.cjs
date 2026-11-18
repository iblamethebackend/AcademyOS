// Requires a production build served at REVIEW_URL (default localhost:3002).
const assert=require('node:assert/strict');
const {chromium}=require('Z:/Rainbow/node_modules/playwright');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const base=process.env.REVIEW_URL||'http://localhost:3002';
 const response=await fetch(base+'/api/version');assert(response.ok);const current=await response.json();assert.match(current.version,/^[a-f0-9]{20}$/);assert.match(response.headers.get('cache-control'),/no-store/);
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.clock.install();
 let remote=current.version,requests=0,fail=false,navigations=0;
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations++});
 await page.route('**/api/version?*',route=>{requests++;return route.fulfill({status:fail?503:200,json:{version:remote}})});
 await page.goto(base+'/invite/accept?invitation=00000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Continue with invitation'}).waitFor();await page.waitForFunction(()=>document.querySelector('.invitation-submit')?.disabled===false);
 // Wait for hydration, then advance the production polling timer.
 const firstCheck=page.waitForResponse(r=>r.url().includes('/api/version?'));await page.clock.runFor(6000);await firstCheck;assert.equal(requests,1);assert.equal(await page.getByLabel('Application update').count(),0);
 remote='new-version-0001';const before=navigations;await page.clock.runFor(60000);await page.getByText('A new version is available',{exact:true}).waitFor();assert.equal(navigations,before,'Must never automatically reload');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Notice overflows on mobile');
 await page.screenshot({path:'test-results/app-update-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Later',exact:true}).click();assert.equal(await page.getByLabel('Application update').count(),0);
 await page.reload();await page.getByRole('button',{name:'Continue with invitation'}).waitFor();await page.waitForFunction(()=>document.querySelector('.invitation-submit')?.disabled===false);await page.clock.runFor(6000);assert.equal(await page.getByLabel('Application update').count(),0,'Dismissal should survive reload');
 remote='new-version-0002';await page.clock.runFor(60000);await page.getByLabel('Application update').waitFor();
 await page.evaluate(()=>{const form=document.createElement('form');form.id='review-saving';form.setAttribute('aria-busy','true');document.body.append(form)});
 const beforeSaving=navigations;await page.getByRole('button',{name:'Reload now',exact:true}).click();await page.getByText('Changes are still saving.',{exact:false}).waitFor();assert.equal(navigations,beforeSaving);
 await page.evaluate(()=>document.getElementById('review-saving').remove());
 await Promise.all([page.waitForEvent('framenavigated',frame=>frame===page.mainFrame()),page.getByRole('button',{name:'Reload now',exact:true}).click()]);
 assert(page.url().includes('/invite/accept?invitation='),'Reload should keep current page');
 await page.getByRole('button',{name:'Continue with invitation'}).waitFor();await page.waitForFunction(()=>document.querySelector('.invitation-submit')?.disabled===false);fail=true;await page.clock.runFor(6000);assert.equal(await page.getByLabel('Application update').count(),0,'Errors must not show a false update');
 const beforeHidden=requests;await page.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'}));await page.clock.runFor(120000);assert.equal(requests,beforeHidden,'Hidden tabs should not poll');
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'))});await page.clock.runFor(10);assert(requests>beforeHidden,'Returning to a tab should recheck');
 console.log('PASS: version endpoint/cache headers, unchanged version, update detection, no automatic reload, dismissal persistence, newer-version reminder, save guard, reload, error handling, hidden tabs and mobile layout.');
 }finally{await browser.close()}})().catch(error=>{console.error(error);process.exit(1)});
