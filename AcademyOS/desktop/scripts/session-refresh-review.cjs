const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');

const source=ts.transpileModule(fs.readFileSync('src/features/account/components/connected-session-activity.tsx','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
}).outputText;

async function fixture(path='/dashboard'){
 const requests=[],destinations=[],issues=[],responses=[],intervals=[],effects=[];
 let time=Date.now(),cleanup;
 const listeners=new Map();
 const jsx=(type,props)=>({type,props});
 const exports={};
 const context={
  exports,
  require:name=>{
   if(name==='react')return {useEffect:callback=>effects.push(callback),useState:initial=>[initial,value=>issues.push(value)]};
   if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'fragment'};
   if(name==='next/navigation')return {usePathname:()=>path};
   if(name==='@/lib/clerk-account-routes')return {clerkAccount:{session:'/auth/clerk/session',signIn:'/login'}};
   if(name==='./demo-session-gate')return {DemoSignOut:()=>null};
   if(name.endsWith('.css'))return {};
   throw Error('Unexpected dependency '+name);
  },
  Date:class extends Date{static now(){return time}},
  AbortController,
  navigator:{onLine:true},
  document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}},
  window:{addEventListener:(name,callback)=>listeners.set(name,callback),removeEventListener:name=>listeners.delete(name),location:{replace:path=>destinations.push(path)}},
  setTimeout:()=>1,clearTimeout(){},
  setInterval:callback=>{intervals.push(callback);return 1},clearInterval(){},
  fetch:async(url,options)=>{
   requests.push({url,method:options?.method??'GET'});
   const next=responses.shift();
   if(!next)throw Error('No response provided for '+url);
   return {ok:next.status>=200&&next.status<300,status:next.status,json:async()=>next.data};
  },
 };
 vm.runInNewContext(source,context,{filename:'connected-session-activity.js'});
 exports.ConnectedSessionActivity();
 const flush=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve))};
 const respond=(status,data)=>responses.push({status,data});
 const start=async()=>{cleanup=effects[0]();await flush()};
 const poll=async()=>{time+=61_000;intervals.forEach(callback=>callback());await flush()};
 return {requests,destinations,issues,respond,start,poll,fire:async name=>{listeners.get(name)?.();await flush()},stop:()=>cleanup?.()};
}

(async()=>{
 const session=await fixture();
 session.respond(200,{active:true});
 await session.start();
 session.respond(401,{code:'WORKSPACE_SESSION_REQUIRED'});
 session.respond(200,{destination:'/dashboard'});
 session.respond(200,{active:true});
 await session.poll();
 assert.deepEqual(session.requests.slice(1),[
  {url:'/api/account/activity',method:'GET'},
  {url:'/auth/clerk/session',method:'POST'},
  {url:'/api/account/activity',method:'GET'},
 ]);
 assert.equal(session.destinations.length,0,'A recoverable school session must not navigate');
 session.respond(401,{code:'WORKSPACE_SESSION_REQUIRED'});
 await session.poll();
 assert(session.issues.includes('Your school session needs to reconnect.'));
 const count=session.requests.length;
 await session.poll();
 assert.equal(session.requests.length,count,'Repeated failures must stop automatic reconnect attempts');
 session.stop();

 const outage=await fixture();
 outage.respond(503,{error:'Temporary outage'});
 await outage.start();
 assert.equal(outage.destinations.length,0);
 outage.respond(200,{active:true});
 await outage.poll();
 assert.equal(outage.requests.length,2);
 await outage.fire('academyos-signout-started');
 await outage.poll();
 assert.equal(outage.requests.length,2,'Background activity must stop during sign-out');
 outage.respond(200,{active:true});
 await outage.fire('academyos-signout-failed');
 assert.equal(outage.requests.length,3,'Activity must resume when the sign-out request fails');
 outage.stop();

 for(const [code,destination] of [['SIGNED_OUT','/login'],['SESSION_INACTIVE','/login?reason=inactive']]){
  const ended=await fixture();
  ended.respond(401,{code});
  await ended.start();
  assert.deepEqual(ended.destinations,[destination]);
  await ended.poll();
  assert.equal(ended.destinations.length,1);
  ended.stop();
 }
 const login=await fixture('/login');
 await login.start();
 assert.equal(login.requests.length,0,'The background check must not race the login handoff');
 login.stop();
 console.log('PASS: in-place session recovery, bounded retry, outage handling, ended sessions, and login isolation.');
})().catch(error=>{console.error(error);process.exitCode=1});
