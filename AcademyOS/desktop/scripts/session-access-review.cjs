const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const {NextRequest}=require('next/server');
function load(file,mocks){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,URL,process,require:name=>name in mocks?mocks[name]:name.endsWith('.css')?{}:require(name)});return exports;}
let signedIn=true,active=true,unavailable=false,signouts=0,touches=[];
const client={auth:{getUser:async()=>({data:{user:signedIn?{id:'user',email_confirmed_at:'2026-11-01T00:00:00Z'}:null},error:null}),signOut:async()=>{signouts++}}};
const {proxy}=load('src/proxy.ts',{'@supabase/ssr':{createServerClient:()=>client},'@/lib/supabase/config':{liveSupabase:true,supabaseConfig:()=>({url:'https://example.invalid',key:'public-placeholder'})},'@/lib/supabase/session-activity':{checkSessionActivity:async(c,u,touch)=>{touches.push(touch);if(unavailable)throw Error('Offline');return {active}}}});
(async()=>{
 for(const path of ['/workspace','/director','/teacher','/staff']){active=false;const response=await proxy(new NextRequest('https://example.invalid'+path));assert.equal(response.status,307);assert(response.headers.get('location').includes('reason=inactive'))}
 const response=await proxy(new NextRequest('https://example.invalid/api/workspace'));assert.equal(response.status,401);assert.equal((await response.json()).code,'SESSION_INACTIVE');
 active=true;await proxy(new NextRequest('https://example.invalid/workspace',{headers:{'sec-fetch-dest':'document'}}));assert.equal(touches.at(-1),true);
 await proxy(new NextRequest('https://example.invalid/workspace',{headers:{'sec-fetch-dest':'document','next-router-prefetch':'1'}}));assert.equal(touches.at(-1),false);
 await proxy(new NextRequest('https://example.invalid/api/workspace'));assert.equal(touches.at(-1),false);
 const before=signouts;unavailable=true;assert.equal((await proxy(new NextRequest('https://example.invalid/workspace'))).status,503);assert.equal(signouts,before);
 unavailable=false;signedIn=false;assert.equal((await proxy(new NextRequest('https://example.invalid/workspace'))).status,307);
 signedIn=true;let destination='/workspace';
 const {default:login}=load('src/app/login/page.tsx',{'next/navigation':{redirect:path=>{throw Error('REDIRECT '+path)}},'@/lib/supabase/config':{liveSupabase:true},'@/lib/supabase/server':{serverSupabase:async()=>client},'@/lib/supabase/account-access':{accountAccess:async()=>({destination})},'@/components/login-screen':{LoginScreen:'login-screen'},'@/lib/demo-auth':{safeDestination:()=>'/workspace'}});
 for(destination of ['/workspace','/director','/teacher','/staff'])await assert.rejects(()=>login({searchParams:Promise.resolve({})}),error=>error.message==='REDIRECT '+destination);
 signedIn=false;assert.equal((await login({searchParams:Promise.resolve({})})).type,'login-screen');
 // Reproduce a member teaching at one school who also owns a different school.
 const selections=new Map([['academyos-workspace','owned-school'],['academyos-staff-view','user']]);
 let owns=true,teaches=true;
 const db={...client,from:()=>{
  const filters={};
  const query={select:()=>query,eq:(key,value)=>{filters[key]=value;return query},order:()=>query,limit:()=>query,
   maybeSingle:async()=>({data:owns&&filters.owner_id==='user'&&(!filters.slug||filters.slug==='rainbow')&&(!filters.id||filters.id==='owned-school')?{id:'owned-school'}:null})};
  return query;
 }};
 const {accountAccess}=load('src/lib/supabase/account-access.ts',{
  'server-only':{},'next/headers':{cookies:async()=>({get:key=>selections.has(key)?{value:selections.get(key)}:undefined})},
  './staff':{staffAccount:async(id,slug,school)=>teaches&&id==='user'&&(!slug||slug==='sdps')&&(!school||school==='teacher-school')?{workspaceId:'teacher-school',member:{role:'Teacher'}}:null},
  '@/lib/account-routing':{staffDestination:()=>'/teacher'}
 });
 signedIn=true;
 assert.equal((await accountAccess(db,'user')).destination,'/teacher');
 assert.equal((await accountAccess(db,'user','rainbow')).destination,'/workspace');
 const {default:ownerLayout}=load('src/app/workspace/layout.tsx',{
  'next/navigation':{redirect:path=>{throw Error('REDIRECT '+path)}},'@/lib/supabase/config':{liveSupabase:true},
  '@/lib/supabase/server':{serverSupabase:async()=>db},'@/lib/supabase/account-access':{accountAccess},
  '@/components/demo-session-gate':{},'@/components/setup-context':{},'@/components/workspace-shell':{}
 });
 await assert.rejects(()=>ownerLayout({children:null}),/REDIRECT \/teacher/);
 selections.clear();selections.set('academyos-staff-workspace','teacher-school');
 assert.equal((await accountAccess(db,'user')).destination,'/teacher');
 teaches=false;
 assert.equal((await accountAccess(db,'user')).destination,'/workspace');
 owns=false;
 await assert.rejects(()=>ownerLayout({children:null}),/REDIRECT \/register-school/);
 // The sign-in destination handler owns the activity check, so proxy must not repeat it.
 let roleLookups=0, activityChecks=0;
 const destinationRequest=new NextRequest('https://example.invalid/api/account/destination');
 const {GET:resolveDestination}=load('src/app/api/account/destination/route.ts',{
  'next/headers':{cookies:async()=>({set(){},delete(){}})},
  '@/lib/supabase/server':{serverSupabase:async()=>client},
  '@/lib/supabase/session-activity':{checkSessionActivity:async()=>{activityChecks++;return {active}}},
  '@/lib/supabase/account-access':{accountAccess:async()=>{roleLookups++;return {kind:'staff',workspaceId:'teacher-school',destination:'/teacher'}}}
 });
 const previousTouches=touches.length;
 await proxy(destinationRequest);
 assert.equal(touches.length,previousTouches);
 active=false;
 const expired=await resolveDestination(destinationRequest);
 assert.equal(expired.status,401);
 assert.equal((await expired.json()).code,'SESSION_INACTIVE');
 assert.equal(roleLookups,0);
 active=true;
 assert.equal((await (await resolveDestination(destinationRequest)).json()).destination,'/teacher');
 assert.equal(activityChecks,2);
 assert.equal(roleLookups,1);
 console.log('PASS: active teacher context, explicit owner school selection, stale membership and direct owner-route guard.');
 console.log('PASS: expired owner/teacher/staff redirects, API rejection, activity versus prefetch/background checks, fail-closed network handling and unauthenticated access.');
})().catch(error=>{console.error(error);process.exit(1)});
