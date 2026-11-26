const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const {NextRequest}=require('next/server');

let authError=null;
const mocks={
 '@clerk/nextjs/server':{},
 'next/headers':{},
 '@/lib/clerk-account':{clerkAccountMode:()=>undefined},
 '@/lib/supabase/admin':{},
 '@/lib/supabase/server':{serverSupabase:async()=>({auth:{signInWithPassword:async()=>({error:authError})}})},
 '@/lib/supabase/config':{liveSupabase:true},
 '@/lib/signup-availability':{},
 '@/lib/supabase/pending-signup':{clearPendingSignup:async()=>{}},
 '@/lib/supabase/invite-codes':{},
 '@/lib/supabase/signup-source':{},
 '@/lib/supabase/signup-verification':{},
 '@/lib/supabase/clerk-session':{},
};
const output=ts.transpileModule(fs.readFileSync('src/app/api/account/entry/route.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const diagnostics=[];
const route={exports:{},URL,AbortSignal,process:{env:{NODE_ENV:'development'}},Buffer,
 console:{warn:(label,details)=>diagnostics.push({label,details})},
 require:name=>name in mocks?mocks[name]:require(name)};
vm.runInNewContext(output,route);

async function signIn(){
 return route.exports.POST(new NextRequest('http://localhost:3000/api/account/entry',{
  method:'POST',headers:{origin:'http://localhost:3000',host:'localhost:3000','Content-Type':'application/json'},
  body:JSON.stringify({action:'sign-in',email:'fixture@example.invalid',password:'FixturePassword123'}),
 }));
}

(async()=>{
 for(const failure of [
  {name:'AuthRetryableFetchError',status:0},
  {name:'AuthRetryableFetchError',status:503},
  {name:'AuthError'},
  {name:'AuthApiError',status:500},
 ]){
  authError={...failure,message:'Internal provider diagnostics must stay private'};
  const response=await signIn();
  assert.equal(response.status,503);
  const body=await response.json();
  assert.match(body.error,/service.*unavailable/i);
  assert.doesNotMatch(body.error,/password|Internal provider/);
  assert.equal(body.destination,undefined);
 }
 for(const status of [400,401]){
  authError={name:'AuthApiError',status,code:'invalid_credentials'};
  const response=await signIn();
  assert.equal(response.status,401);
  assert.match((await response.json()).error,/email and password/);
 }
 authError={name:'AuthApiError',status:429};
 assert.equal((await signIn()).status,429);
 authError=null;
 const success=await signIn();
 assert.equal(success.status,200);
 assert.equal((await success.json()).destination,'/dashboard');
 assert.equal(diagnostics.length,7);
 assert(diagnostics.some(entry=>entry.details.code==='invalid_credentials'));
 assert.doesNotMatch(JSON.stringify(diagnostics),/FixturePassword|fixture@example|Internal provider/);
 route.process.env.NODE_ENV='production';
 authError={name:'AuthApiError',status:400,code:'invalid_credentials'};
 assert.equal((await signIn()).status,401);
 assert.equal(diagnostics.length,7,'Development diagnostics must not be logged in production.');
 console.log('PASS: auth network failures and outages return 503; credentials, rate limiting and successful sign-in keep their behavior.');
})().catch(error=>{console.error(error);process.exitCode=1});
