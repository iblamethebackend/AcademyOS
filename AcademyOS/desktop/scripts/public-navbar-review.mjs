import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=new URL(process.env.BASE_URL||'http://127.0.0.1:3000');
assert(['localhost','127.0.0.1','[::1]'].includes(base.hostname),'Use a local AcademyOS preview.');
const executablePath=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch({
  headless:true,
  ...(executablePath?{executablePath}:{channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'}),
});

try {
  const context=await browser.newContext({
    viewport:{width:360,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce',
  });
  await context.route('**/*',route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
  const page=await context.newPage();
  await page.goto(base.href,{waitUntil:'domcontentloaded'});
  const header=page.locator('.public-navbar-row');
  const cta=header.locator('.public-navbar-actions').getByRole('link',{name:'Get Started',exact:true});
  const toggle=header.getByRole('button',{name:'Open navigation'});
  await cta.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const widths=[320,345,346,360,375,390,393,412,430,767,768,1080,1440];

  for(const width of widths) {
    await page.setViewportSize({width,height:780});
    const measured=await header.evaluate(row=>{
      const box=selector=>row.querySelector(selector).getBoundingClientRect();
      const brand=box('.public-navbar-brand .academy-brand');
      const cta=box('.public-navbar-actions .public-navbar-cta');
      const menu=box('.public-navbar-toggle');
      const label=row.querySelector('.public-navbar-actions .public-navbar-cta > span');
      return {
        brandGap:cta.left-brand.right,buttonHeight:cta.height,menuWidth:menu.width,menuHeight:menu.height,
        menuGap:menu.left-cta.right,ctaRight:cta.right,rowRight:row.getBoundingClientRect().right,
        labelFits:label.scrollWidth<=label.clientWidth+1,
        pageFits:document.documentElement.scrollWidth<=innerWidth+1,
      };
    });
    assert(measured.brandGap>=7.5,`Brand and signup button need clear space at ${width}px. Gap ${measured.brandGap}px.`);
    assert(measured.labelFits,`Signup label is clipped at ${width}px.`);
    assert(measured.pageFits,`The page overflows at ${width}px.`);
    assert(measured.ctaRight<=measured.rowRight,`The signup button escapes the header at ${width}px.`);
    if(width<=1080){
      assert(measured.menuGap>=3.5,`Signup and menu buttons touch at ${width}px.`);
      assert(measured.menuWidth>=44&&measured.menuHeight>=44,`The menu target is too small at ${width}px.`);
    }
    if(width<768)assert(measured.buttonHeight>=44,`The signup target is too small at ${width}px.`);
  }

  await page.setViewportSize({width:360,height:780});
  assert.equal(await cta.getAttribute('href'),'/signup');
  await toggle.tap();
  const menu=header.getByRole('navigation',{name:'Main navigation'});
  const signup=menu.getByRole('link',{name:'Get Started',exact:true});
  const login=menu.getByRole('link',{name:'Log in',exact:true});
  await signup.waitFor();
  await login.waitFor();
  assert.equal(await login.getAttribute('href'),'/login');
  const pill=await login.evaluate(link=>{
    const style=getComputedStyle(link);
    return {border:style.borderTopWidth,radius:style.borderRadius,alignment:style.justifyContent};
  });
  assert.deepEqual(pill,{border:'1px',radius:'9999px',alignment:'center'});
  const [loginBox,signupBox]=await Promise.all([login.boundingBox(),signup.boundingBox()]);
  assert(loginBox.height>=44&&Math.abs(loginBox.width-signupBox.width)<1);
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await toggle.tap();
  await menu.waitFor();
  await header.getByRole('button',{name:'Close navigation'}).tap();
  await menu.waitFor({state:'hidden'});
  console.log('PASS: mobile signup and brand spacing, full label, touch targets, and menu interaction across responsive widths.');
} finally {
  await browser.close();
}
