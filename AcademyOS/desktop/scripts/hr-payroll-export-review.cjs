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
const otherSchool='00000000-0000-4000-8000-000000000002';
const month='2026-11',today='2026-11-28';
const payroll={
  campus:'North, "Main"',
  records:[
    {id:'a1',name:'नेहा शर्मा',role:'Teacher',netPaise:5025050,paidOn:'2026-11-27',reference:'000123'},
    {id:'a2',name:'Alex "A" Sample',role:'Front office',netPaise:1999999998,paidOn:null,reference:null},
    {id:'a3',name:'Maya Sample',role:'Teacher',netPaise:0,paidOn:null,reference:null},
    {id:'a4',name:'  ＋check',role:'Teacher',netPaise:1,paidOn:'2026-11-27',reference:'=1+1'},
  ],
};
const calls=[];
let verified=false,role='teacher',dbError;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const exportLib=load('src/features/hr/server/hr-payroll-export.ts',{'server-only':{},'./csv':load('src/shared/lib/csv.ts')});
const {GET}=load('src/app/api/staff/hr/payroll/export/route.ts',{
  '@/lib/academic-timetable':{academicToday:()=>today},
  '@/lib/hr-payroll':load('src/features/hr/lib/hr-payroll.ts'),
  '@/lib/hr-payroll-export':exportLib,
  '@/lib/supabase/academic-timetable':{
    academicReply:reply,
    academicScope:async(id,audience)=>{
      assert.equal(audience,'hr');
      if(!verified)return {failure:reply({},401)};
      if(id!==workspace||role!==audience)return {failure:reply({},403)};
      return {state:{},revision:9,memberId:'north-hr',admin:{rpc:async(name,args)=>{
        calls.push({name,args});
        return {data:dbError?null:payroll,error:dbError};
      }}};
    },
  },
  '@/lib/supabase/family-access':{familyStorageMissing:error=>error?.code==='PGRST202'},
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
});
const get=(fields={})=>GET({nextUrl:new URL('https://school.example.test/?'+new URLSearchParams({
  workspaceId:workspace,campus:'north campus',month,...fields,
}))});

async function main() {
  assert.equal((await get()).status,401);
  verified=true;
  assert.equal((await get()).status,403);
  role='director';
  assert.equal((await get()).status,403);
  role='hr';
  assert.equal((await get({workspaceId:otherSchool})).status,403);
  for(const fields of [{campus:''},{campus:' north'},{campus:'x\r\ny'},{month:'2026-15'},{month:'0000-01'}]) {
    assert.equal((await get(fields)).status,400);
  }
  assert.equal(calls.length,0);

  for(const [code,status] of [['42501',403],['40001',409],['22023',400],['PGRST202',503]]) {
    dbError={code,message:'Sample error'};
    const response=await get();
    assert.equal(response.status,status);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
  }
  dbError=undefined;
  const response=await get({q:'Alex',payout:'unpaid',page:'2',memberId:'other-staff'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="payroll-north-campus-2026-11.csv"');
  assert.deepEqual(calls.at(-1),{name:'academyos_export_hr_payroll',args:{
    p_workspace:workspace,p_revision:9,p_member:'north-hr',p_campus:'north campus',p_period:'2026-11-01',p_today:today,
  }});
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
  const [header,paid,unpaid,zero,formula,end]=bytes.toString('utf8').slice(1).split('\r\n');
  assert.equal(header,'"Payroll month","Campus","Staff ID","Staff name","Role","Net pay (INR)","Payout status","Payment date","Payment reference"');
  assert.equal(paid,'"2026-11","North, ""Main""","a1","नेहा शर्मा","Teacher",50250.50,"Paid","2026-11-27","000123"');
  assert.match(unpaid,/"Alex ""A"" Sample","Front office",19999999\.98,"Unpaid","",""$/);
  assert.match(zero,/,0\.00,"No payout due","",""$/);
  assert.ok(formula.includes('"\'  ＋check"')&&formula.endsWith('"\'=1+1"'));
  assert.equal(end,'');
  if(process.argv[2])fs.writeFileSync(process.argv[2],bytes);
  console.log('Payroll CSV API passed: HR scope, approved-only errors, full export request, UTF-8, numeric INR, CSV escaping and private downloads.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
