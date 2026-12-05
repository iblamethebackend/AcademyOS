const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');

function load(file,mocks={}) {
  const exports={};
  const code=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const {outputText}=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  new Function('require','exports',outputText)(name=>mocks[name]??require(name),exports);
  return exports;
}

const workspace='00000000-0000-4000-8000-000000000001';
const actor='00000000-0000-4000-8000-000000000002';
const origin='https://school.example.test';
const today='2026-11-28';
let verified=false,role='teacher',dbError;
const calls=[];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const mocks={
  '@/lib/academic-timetable':{academicToday:()=>today},
  '@/lib/hr-payroll':load('src/features/hr/lib/hr-payroll.ts'),
  '@/lib/request-origin':{isSameOrigin:request=>request.headers.get('origin')===origin},
  '@/lib/staff-tasks':load('src/features/staff-shell/lib/staff-tasks.ts',{'./staff-members':{},'./invitation-department':{}}),
  '@/lib/supabase/academic-timetable':{
    academicReply:reply,
    academicScope:async(id,audience)=>{
      assert.equal(audience,'hr');
      if(!verified)return {failure:reply({},401)};
      if(id!==workspace||role!==audience)return {failure:reply({},403)};
      return {state:{},userId:actor,memberId:'north-hr',revision:7,admin:{rpc:async(name,args)=>{
        calls.push({name,args});
        return {data:{status:'approved',records:[]},error:dbError};
      }}};
    },
  },
  '@/lib/supabase/family-access':{familyStorageMissing:error=>error?.code==='PGRST202'},
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
};
const {POST}=load('src/app/api/staff/hr/payroll/payouts/route.ts',mocks);
const {GET}=load('src/app/api/staff/hr/payroll/route.ts',mocks);
const valid={workspaceId:workspace,campus:'north',month:'2026-11',staff:'alex',paidOn:'2026-11-27',reference:' UTR-123 '};
const post=(fields={},requestOrigin=origin)=>POST(new Request(origin,{method:'POST',headers:{origin:requestOrigin},body:JSON.stringify({...valid,...fields})}));
const get=(fields={})=>GET({nextUrl:new URL(origin+'/?'+new URLSearchParams({workspaceId:workspace,...fields}))});

async function main() {
  assert.equal((await post()).status,401);
  verified=true;
  assert.equal((await post()).status,403);
  assert.equal((await get({payout:'paid'})).status,403);
  role='director';
  assert.equal((await post()).status,403);
  role='hr';
  assert.equal((await post({workspaceId:actor})).status,403);
  assert.equal((await post({},'https://outside.example.test')).status,403);
  for(const fields of [
    {paidOn:'2026-11-29'},{paidOn:'2026-02-30'},{paidOn:'0000-01-01'},
    {reference:' '},{reference:'bad\nref'},{reference:'x'.repeat(121)},{staff:'a b '},{month:'11'},
  ])assert.equal((await post(fields)).status,400);
  assert.equal((await get({payout:'pending'})).status,400);
  assert.equal(calls.length,0);
  const saved=await post({actor:workspace,memberId:'another-hr'});
  assert.equal(saved.status,200);
  assert.equal(saved.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(calls.at(-1),{name:'academyos_record_hr_payroll_payout',args:{
    p_workspace:workspace,p_revision:7,p_actor:actor,p_member:'north-hr',
    p_campus:'north',p_period:'2026-11-01',p_today:today,p_staff:'alex',p_paid_on:'2026-11-27',p_reference:'UTR-123',
  }});
  const filtered=await get({campus:'north',month:'2026-11',q:'Alex',page:'1',payout:'unpaid'});
  assert.equal(filtered.status,200);
  assert.equal(filtered.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(calls.at(-1),{name:'academyos_read_hr_payroll_payouts',args:{
    p_workspace:workspace,p_revision:7,p_member:'north-hr',p_campus:'north',
    p_period:'2026-11-01',p_today:today,p_query:'Alex',p_page:1,p_payout_status:'unpaid',
  }});
  for(const [code,status] of [['40001',409],['42501',403],['22023',400],['PGRST202',503]]) {
    dbError={code,message:'Sample error'};
    assert.equal((await post()).status,status);
  }
  console.log('Payroll payouts API passed: verified HR access, origin and tenant boundaries, inputs, filters, actor binding and private responses.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
