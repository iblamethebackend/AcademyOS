const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');

function load(file,mocks={}) {
  const code=fs.readFileSync(file,'utf8');
  const {outputText}=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const exports={};
  new Function('require','exports',outputText)(name=>mocks[name]??require(name),exports);
  return exports;
}

const camp='00000000-0000-4000-8000-000000000001',workspaceId='00000000-0000-4000-8000-000000000002';
const origin='https://school.example.test';
const rows=[
  {name:'Meera, "M"',reference:'001',status:'approved'},
  {name:'रवि',reference:'=1+1',status:'declined'},
  {name:'  +Test',reference:'Case\n2',status:'pending'},
];
let allowed=false,dbResult={data:rows},calls=0;
const {POST}=load('src/app/api/staff/medical-room/camps/consent-register/export/route.ts',{
  '@/lib/csv':load('src/lib/csv.ts'),
  '@/lib/medical-camps':load('src/lib/medical-camps.ts'),
  '@/lib/medical-room':load('src/lib/medical-room.ts'),
  '@/lib/request-origin':load('src/lib/request-origin.ts'),
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
  '@/lib/supabase/academic-timetable':{
    academicReply:(data,status)=>Response.json(data,{status}),
    academicScope:async(id,role)=>{
      assert.equal(role,'medical');assert.equal(id,workspaceId);
      if(!allowed)return {failure:new Response(null,{status:401})};
      return {revision:2,userId:'staff-user',memberId:'medical',admin:{rpc:async(name,args)=>{
        assert.equal(name,'academyos_export_medical_camp_consent');
        assert.deepEqual(args,{p_workspace:workspaceId,p_revision:2,p_actor:'staff-user',p_member:'medical',p_campus:'north',p_camp:camp});
        calls++;
        return dbResult;
      }}};
    },
  },
});
const request=(body={},requestOrigin=origin)=>POST({
  nextUrl:new URL(origin),headers:new Headers({origin:requestOrigin}),
  json:async()=>({camp,workspaceId,campus:'north',...body}),
});

(async()=>{
  assert.equal((await request({},'https://other.example')).status,403);
  assert.equal((await request({camp:'invalid'})).status,400);
  assert.equal((await request()).status,401);
  assert.equal(calls,0);
  allowed=true;
  const csv=await request({page:1,status:'approved',p_actor:'spoofed'});
  assert.equal(csv.headers.get('cache-control'),'private, no-store');
  assert.equal(csv.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(csv.headers.get('content-disposition'),'attachment; filename="vaccination-consent-'+camp+'.csv"');
  const header='"Student name","Admission number","Consent status"\r\n';
  const bytes=Buffer.from(await csv.arrayBuffer());
  assert.equal(bytes.toString('utf8'),'\ufeff'+header+'"Meera, ""M""","001","Approved"\r\n"रवि","\'=1+1","Declined"\r\n"\'  +Test","Case\n2","Pending"\r\n');
  dbResult={data:[]};
  assert.equal(await (await request()).text(),header);
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={error:{code,message:'Fixture error'}};
    const res=await request();
    assert.equal(res.status,status);
    assert.equal(res.headers.get('content-disposition'),null);
  }
  console.log('PASS scoped CSV route, full roster, UTF-8, quoted fields, formula protection, audit errors and empty exports.');
})().catch(error=>{console.error(error);process.exitCode=1});
