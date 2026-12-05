const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');

function load(file,imports={}) {
  const exports={};
  const {outputText}=ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
  });
  new Function('require','exports',outputText)(name=>imports[name]??require(name),exports);
  return exports;
}

const workspace='00000000-0000-4000-8000-000000000001';
const otherSchool='00000000-0000-4000-8000-000000000002';
const timeZone='Asia/Kolkata';
const slip={
  month:'2026-11',approvedAt:'2026-12-01T20:00:00Z',school:'Sample Academy',
  campus:'North Campus',name:'Neha नेहा शर्मा',role:'Teacher',
  grossPaise:5000000,extrasPaise:125050,deductionsPaise:100000,
};
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const pdf=load('src/features/hr/server/hr-payslip-pdf.ts',{
  'server-only':{},
  './hr-payslips':load('src/features/hr/lib/hr-payslips.ts'),
});
let signedIn=true,verified=true,member='neha',storageError;
const calls=[];
const {GET}=load('src/app/api/staff/hr/payslips/route.ts',{
  '@/lib/academic-timetable':{academicTimezone:()=>timeZone},
  '@/lib/hr-payroll':load('src/features/hr/lib/hr-payroll.ts'),
  '@/lib/hr-payslip-pdf':pdf,
  '@/lib/supabase/academic-timetable':{
    academicReply:reply,
    academicScope:async(school,scope)=>{
      assert.equal(scope,'staff');
      if(!signedIn||!verified)return {failure:reply({error:'Sign in with a verified school account.'},401)};
      if(school!==workspace||!member)return {failure:reply({error:'An active staff assignment is required.'},403)};
      return {state:{},memberId:member,revision:9,admin:{rpc:async(name,args)=>{
        calls.push({name,args});
        const owned=args.p_member==='neha'&&(!args.p_period||args.p_period==='2026-11-01');
        return {data:{payslips:owned?[slip]:[],hasMore:false},error:storageError};
      }}};
    },
  },
  '@/lib/supabase/family-access':{familyStorageMissing:error=>error?.code==='PGRST202'},
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
});

const get=params=>GET({nextUrl:new URL('https://school.example.test/?'+new URLSearchParams({workspaceId:workspace,...params}))});

async function main() {
  signedIn=false;
  assert.equal((await get({month:slip.month})).status,401);
  signedIn=true;
  verified=false;
  assert.equal((await get()).status,401);
  verified=true;
  assert.equal((await get({workspaceId:otherSchool,month:slip.month})).status,403);
  member='';
  assert.equal((await get()).status,403);
  for(const params of [{month:'0000-01'},{month:'2026-13'},{month:'11'},{month:slip.month,page:'1'},{page:'-1'}])
    assert.equal((await get(params)).status,400);
  assert.equal(calls.length,0);

  member='another-staff-member';
  const spoofed={memberId:'neha'};
  const list=await get(spoofed);
  assert.equal(list.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await list.json(),{payslips:[],hasMore:false,timeZone});
  const download=await get({...spoofed,month:slip.month});
  assert.equal(download.status,404);
  assert.equal(download.headers.get('cache-control'),'private, no-store');
  assert.equal(calls.at(-1).args.p_member,member);

  member='neha';
  assert.deepEqual(await (await get({memberId:'another-staff-member'})).json(),{payslips:[slip],hasMore:false,timeZone});
  assert.equal((await get({month:'2026-10'})).status,404);
  const response=await get({month:slip.month});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal(response.headers.get('content-type'),'application/pdf');
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="payslip-2026-11.pdf"');
  assert.deepEqual(calls.at(-1),{name:'academyos_read_hr_payslips',args:{
    p_workspace:workspace,p_revision:9,p_member:'neha',p_period:'2026-11-01',p_page:0,
  }});
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0,8).toString(),'%PDF-1.3');
  if(process.argv[2])fs.writeFileSync(process.argv[2],bytes);

  storageError={code:'PGRST202'};
  assert.equal((await get()).status,503);
  console.log('Payslip API passed: verified membership, private cache, member and school isolation, valid periods and PDF download.');
}

main().catch(error=>{console.error(error);process.exitCode=1});
