const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const {NextRequest}=require('next/server');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,filename);
const {makeRegisteredState}=require('../src/features/account/lib/school-registration.ts');
const {saveCampus,createCampusDraft}=require('../src/features/school-setup/lib/campuses.ts');
const workspaceId='01234567-1000-4000-8000-000000000001';
const stored=makeRegisteredState({ownerName:'Campus Reviewer',email:'owner@example.invalid',name:'Review School',slug:'review-school',board:'CBSE',city:'Delhi',phone:'+91 9876543210',address:'10 School Road, Delhi, India 110001'});
stored.departmentRecords=[{departmentId:'finance',title:'Preserved operational record'}];
stored.staffTasks=[{id:'existing-task',title:'Preserved task'}];
const {schoolAdminWorkspace}=require('../src/features/school-setup/lib/school-admin.ts');
const visible=schoolAdminWorkspace({configuration:stored},'owner@example.invalid').configuration;
let user={id:'owner',email:'owner@example.invalid',email_confirmed_at:'2026-11-01T00:00:00Z'};
let saved=null;
const admin={from:()=>{
 const filters={};let update;
 const query={select:()=>query,eq:(name,value)=>{filters[name]=value;return query;},update:value=>{update=value;return query;},maybeSingle:async()=>{
  if(filters.owner_id!=='owner'||filters.id!==workspaceId||filters.revision!==1)return {data:null,error:null};
  if(update){saved=update;return {data:{revision:2},error:null};}
  return {data:{configuration:stored},error:null};
 }};return query;
}};
const mocks={
 'next/headers':{cookies:async()=>({get:()=>({value:workspaceId})})},
 '@/lib/signup-availability':{signupsPaused:false},
 '@/lib/supabase/admin':{adminSupabase:()=>admin},
 '@/lib/supabase/server':{serverSupabase:async()=>({auth:{getUser:async()=>({data:{user},error:null})}})},
 '@/lib/supabase/config':{liveSupabase:true},
 '@/lib/supabase/account-access':{},
};
const compiled=ts.transpileModule(fs.readFileSync('src/app/api/workspace/route.ts','utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const output={exports:{}};
new Function('require','module','exports',compiled)(name=>name in mocks?mocks[name]:name.startsWith('@/')?require(path.join('..','src',name.slice(2)+'.ts')):require(name),output,output.exports);
async function patch(state,revision=1){return output.exports.PATCH(new NextRequest('http://localhost:3000/api/workspace',{
 method:'PATCH',headers:{host:'localhost:3000',origin:'http://localhost:3000','Content-Type':'application/json'},
 body:JSON.stringify({workspaceId,state,revision}),
}));}
(async()=>{
 const added=saveCampus(visible,{...createCampusDraft(),name:'East campus',code:'EAST',city:'Delhi',address:'42 School Road, Delhi, India 110001',phone:'+91 9876543210',email:'east@example.invalid'});
 const response=await patch(added);assert.equal(response.status,200,JSON.stringify(await response.json()));
 assert.equal(saved.configuration.campuses.length,2);
 assert.deepEqual(saved.configuration.campuses[0],stored.campuses[0]);
 assert.deepEqual(saved.configuration.departmentRecords,stored.departmentRecords);
 assert.deepEqual(saved.configuration.staffTasks,stored.staffTasks);
 assert.equal(saved.configuration.campuses[1].email,'east@example.invalid');
 for(const invalid of [
  {...added,campuses:[added.campuses[0],{...added.campuses[1],code:'MAIN'}]},
  {...added,campuses:[added.campuses[0],{...added.campuses[1],address:''}]},
  {...added,campuses:[added.campuses[0],{...added.campuses[1],phone:'123'}]},
 ]){saved=null;assert.equal((await patch(invalid)).status,400);assert.equal(saved,null);}
 saved=null;assert.equal((await patch(added,2)).status,409);assert.equal(saved,null);
 user={...user,id:'another-owner'};assert.equal((await patch(added)).status,409);assert.equal(saved,null);
 user=null;assert.equal((await patch(added)).status,401);assert.equal(saved,null);
 console.log('PASS: owner campus creation persists contacts, preserves operational records, validates new campuses, and enforces revision and owner checks.');
})().catch(error=>{console.error(error);process.exitCode=1});
