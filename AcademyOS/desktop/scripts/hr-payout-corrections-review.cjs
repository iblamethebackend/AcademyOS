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
const origin='https://school.example.test',today='2026-11-28',timeZone='Asia/Kolkata';
const detail={receipt:{paidOn:'2026-11-27',reference:'UTR-421'},revision:3,history:[]};
let verified=false,role='staff',dbError;
const calls=[];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const {GET,POST}=load('src/app/api/staff/hr/payroll/payouts/route.ts',{
  '@/lib/academic-timetable':{academicToday:()=>today,academicTimezone:()=>timeZone},
  '@/lib/hr-payroll':load('src/features/hr/lib/hr-payroll.ts'),
  '@/lib/request-origin':{isSameOrigin:request=>request.headers.get('origin')===origin},
  '@/lib/staff-tasks':load('src/features/staff-shell/lib/staff-tasks.ts',{'./staff-members':{},'./invitation-department':{}}),
  '@/lib/supabase/academic-timetable':{
    academicReply:reply,
    academicScope:async(id,scope)=>{
      assert.equal(scope,'hr');
      if(!verified)return {failure:reply({},401)};
      if(id!==workspace||role!==scope)return {failure:reply({},403)};
      return {state:{},userId:actor,memberId:'north-hr',revision:7,admin:{rpc:async(name,args)=>{
        calls.push({name,args});
        return {data:detail,error:dbError};
      }}};
    },
  },
  '@/lib/supabase/family-access':{familyStorageMissing:error=>error?.code==='PGRST202'},
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
});
const selection={workspaceId:workspace,campus:'north',month:'2026-11',staff:'alex'};
const details={action:'correct',revision:3,paidOn:'2026-11-27',reference:' UTR-123 ',reason:' Mistyped UTR '};
const post=(fields={},requestOrigin=origin)=>POST(new Request(origin,{
  method:'POST',headers:{origin:requestOrigin},body:JSON.stringify({...selection,...details,...fields}),
}));
const get=(fields={})=>GET({nextUrl:new URL(origin+'/?'+new URLSearchParams({...selection,...fields}))});

async function main() {
  assert.equal((await get()).status,401);
  assert.equal((await post()).status,401);
  verified=true;
  assert.equal((await get()).status,403);
  assert.equal((await post()).status,403);
  role='director';
  assert.equal((await get()).status,403);
  role='hr';
  assert.equal((await get({workspaceId:actor})).status,403);
  assert.equal((await post({},'https://outside.example.test')).status,403);
  for(const fields of [
    {revision:undefined},{revision:2147483647},{reason:' '},{reason:'two\nlines'},
    {reason:'x'.repeat(501)},{action:'reverse-transfer'},{paidOn:'2026-12-01'},{action:'undo'},
  ])assert.equal((await post(fields)).status,400);
  assert.equal((await get({staff:''})).status,400);
  assert.equal(calls.length,0);

  const read=await get({memberId:'forged'});
  assert.equal(read.status,200);
  assert.equal(read.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await read.json(),{...detail,timeZone});
  assert.deepEqual(calls.at(-1),{name:'academyos_read_hr_payroll_payout_detail',args:{
    p_workspace:workspace,p_revision:7,p_member:'north-hr',p_campus:'north',
    p_period:'2026-11-01',p_today:today,p_staff:'alex',
  }});

  assert.equal((await post({actor:workspace,memberId:'forged'})).status,200);
  assert.deepEqual(calls.at(-1),{name:'academyos_change_hr_payroll_payout',args:{
    p_workspace:workspace,p_revision:7,p_actor:actor,p_member:'north-hr',p_campus:'north',
    p_period:'2026-11-01',p_today:today,p_staff:'alex',p_paid_on:'2026-11-27',p_reference:'UTR-123',
    p_action:'correct',p_expected:3,p_reason:'Mistyped UTR',
  }});
  const undo={action:'undo',paidOn:undefined,reference:undefined,reason:'Wrong row'};
  assert.equal((await post(undo)).status,200);
  assert.deepEqual(calls.at(-1).args,{
    ...calls.at(-2).args,p_action:'undo',p_paid_on:null,p_reference:null,p_reason:'Wrong row',
  });
  assert.equal((await post({action:'record',revision:4,reason:undefined})).status,200);
  assert.equal(calls.at(-1).args.p_expected,4);
  assert.equal(calls.at(-1).args.p_reason,null);

  for(const [code,status] of [['40001',409],['42501',403],['22023',400],['PGRST202',503]]) {
    dbError={code,message:'Sample error'};
    assert.equal((await post(undo)).status,status);
    assert.equal((await get()).status,status);
  }
  console.log('Payout corrections API passed: private history, authorized HR scope, reason and revision checks, corrections and undo.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
