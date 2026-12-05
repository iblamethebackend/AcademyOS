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
let received;
const csvText=load('src/shared/lib/csv.ts');
const mocks={
  '@/lib/csv':csvText,
  '@/lib/medical-camps':load('src/features/medical/lib/medical-camps.ts',{'./csv':csvText}),
  '@/lib/staff-tasks':load('src/features/staff-shell/lib/staff-tasks.ts',{'./staff-members':{},'./invitation-department':{}}),
  '@/lib/medical-room':load('src/features/medical/lib/medical-room.ts'),
  '@/lib/request-origin':load('src/server/http/request-origin.ts'),
  '@/lib/workspace-roles':{workspaceIdPattern:/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i},
  '@/lib/supabase/academic-timetable':{
    academicReply:(data,status)=>Response.json(data,{status}),
    academicScope:async(id,role)=>{
      assert.equal(role,'medical');assert.equal(id,workspaceId);
      if(!allowed)return {failure:new Response(null,{status:401})};
      return {revision:2,userId:'staff-user',memberId:'medical',admin:{rpc:async(name,args)=>{
        received={name,args};
        calls++;
        return dbResult;
      }}};
    },
  },
};
const {POST}=load('src/app/api/staff/medical-room/camps/consent-register/export/route.ts',mocks);
const {POST:historyPost}=load('src/app/api/staff/medical-room/camps/consent-register/export-history/route.ts',mocks);
const historyRequest=(filters={},requestOrigin=origin)=>historyPost({
  method:'POST',nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...filters})),
  headers:new Headers({origin:requestOrigin}),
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
  assert.deepEqual(received,{name:'academyos_export_medical_camp_consent',args:{
    p_workspace:workspaceId,p_revision:2,p_actor:'staff-user',p_member:'medical',p_campus:'north',p_camp:camp,
  }});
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
  allowed=false;
  const before=calls;
  assert.equal((await historyRequest({},'https://other.example')).status,403);
  assert.equal((await historyRequest({through:'2026-02-30'})).status,400);
  assert.equal((await historyRequest({exporter:'invalid'})).status,400);
  assert.equal((await historyRequest()).status,401);
  assert.equal(calls,before);
  allowed=true;
  const exporter='00000000-0000-4000-8000-000000000003';
  dbResult={data:[{id:'internal-id',exporter:'=Nurse, "रवि"',exportedAt:'2026-11-01T00:00:00+05:30',students:12}]};
  const history=await historyRequest({from:'2026-11-01',through:'2026-11-07',exporter,page:'2',p_member:'spoofed'});
  assert.deepEqual(received,{name:'academyos_medical_camp_export_history',args:{
    p_workspace:workspaceId,p_revision:2,p_actor:'staff-user',p_member:'medical',p_campus:'north',p_camp:camp,
    p_page:null,p_from:'2026-11-01',p_through:'2026-11-07',p_exporter:exporter,p_csv:true,
  }});
  assert.equal(history.status,200);
  assert.equal(history.headers.get('content-disposition'),'attachment; filename="vaccination-consent-export-history-'+camp+'.csv"');
  assert.equal(history.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(history.headers.get('cache-control'),'private, no-store');
  assert.equal(history.headers.get('x-content-type-options'),'nosniff');
  const historyHeader='"Exported by","Exported at (UTC)","Students included"\r\n';
  assert.equal(Buffer.from(await history.arrayBuffer()).toString('utf8'),
    '\ufeff'+historyHeader+'"\'=Nurse, ""रवि""","2026-10-31T18:30:00.000Z","12"\r\n');
  dbResult={data:[]};
  assert.equal(await (await historyRequest()).text(),historyHeader);
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={error:{code,message:'Fixture error'}};
    const denied=await historyRequest();
    assert.equal(denied.status,status);
    assert.equal(denied.headers.get('content-disposition'),null);
  }
  const {GET:readDownloads,POST:exportDownloads}=load('src/app/api/staff/medical-room/camps/consent-register/export-history/downloads/route.ts',mocks);
  const logRequest=(extra={})=>readDownloads({nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...extra}))});
  allowed=false;
  const callsBeforeLog=calls;
  assert.equal((await logRequest({page:'invalid'})).status,400);
  assert.equal((await logRequest({camp:'bad'})).status,400);
  for(const filters of [{from:'2026-02-30'},{through:'0000-12-31'},{from:'2026-11-30',through:'2026-11-01'},{downloader:'invalid'}]){
    assert.equal((await logRequest(filters)).status,400);
  }
  assert.equal((await logRequest()).status,401);
  assert.equal(calls,callsBeforeLog);
  allowed=true;
  dbResult={data:{records:[],hasMore:false,downloaders:[{id:exporter,label:'Nurse A (north)'}]}};
  await logRequest();
  assert.deepEqual([received.args.p_from,received.args.p_through,received.args.p_downloader],[null,null,null]);
  assert.deepEqual(await (await logRequest({page:'1',from:'2026-11-01',through:'2026-11-07',downloader:exporter,p_actor:'spoof'})).json(),dbResult.data);
  assert.deepEqual(received,{name:'academyos_medical_camp_download_log',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:1,
    p_from:'2026-11-01',p_through:'2026-11-07',p_downloader:exporter,
  }});
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:{records:['unreleased']},error:{code,message:'Fixture error'}};
    const response=await logRequest();
    assert.equal(response.status,status);
    const problem=await response.json();
    assert.equal(problem.records,undefined);
    assert.equal(problem.downloaders,undefined);
  }
  const logCsvRequest=(filters={},requestOrigin=origin)=>exportDownloads({
    method:'POST',nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...filters})),
    headers:new Headers({origin:requestOrigin}),
  });
  allowed=false;
  const beforeLogCsv=calls;
  assert.equal((await logCsvRequest({},'https://other.example')).status,403);
  assert.equal((await logCsvRequest({downloader:'bad'})).status,400);
  assert.equal((await logCsvRequest({from:'2026-11-30',through:'2026-11-01'})).status,400);
  assert.equal((await logCsvRequest()).status,401);
  assert.equal(calls,beforeLogCsv);
  allowed=true;
  dbResult={data:[
    {id:'private-log-id',downloadedBy:'=Nurse, "रवि"',downloadedAt:'2026-11-01T00:00:00+05:30',
      from:'2026-10-02',through:null,exporter:'+Example, RN',exports:0},
    {id:'private-log-id-2',downloadedBy:'Nurse Shah',downloadedAt:'2026-10-31T18:27:00Z',
      from:null,through:'2026-10-31',exporter:null,exports:17},
  ]};
  const logCsv=await logCsvRequest({from:'2026-11-01',through:'2026-11-07',downloader:exporter,page:'2',p_actor:'spoofed'});
  assert.deepEqual(received,{name:'academyos_medical_camp_download_log',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:null,
    p_from:'2026-11-01',p_through:'2026-11-07',p_downloader:exporter,p_csv:true,
  }});
  assert.equal(logCsv.status,200);
  assert.equal(logCsv.headers.get('cache-control'),'private, no-store');
  assert.equal(logCsv.headers.get('x-content-type-options'),'nosniff');
  assert.equal(logCsv.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(logCsv.headers.get('content-disposition'),'attachment; filename="vaccination-consent-download-log-'+camp+'.csv"');
  const logHeader='"Downloaded by","Downloaded at (UTC)","Original filter: export date from","Original filter: export date through","Original filter: exported by","Exports included"\r\n';
  assert.equal(Buffer.from(await logCsv.arrayBuffer()).toString('utf8'),'\ufeff'+logHeader+
    '"\'=Nurse, ""रवि""","2026-10-31T18:30:00.000Z","2026-10-02","","\'+Example, RN","0"\r\n'+
    '"Nurse Shah","2026-10-31T18:27:00.000Z","","2026-10-31","All exporters","17"\r\n');
  dbResult={data:[]};
  assert.equal(await (await logCsvRequest()).text(),logHeader);
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:[{downloadedBy:'Undisclosed staff'}],error:{code,message:'Fixture error'}};
    const response=await logCsvRequest();
    assert.equal(response.status,status);
    assert.equal(response.headers.get('content-disposition'),null);
    assert(!(await response.text()).includes('Undisclosed staff'));
  }
  const {GET:readLogExports,POST:exportLogExports}=load('src/app/api/staff/medical-room/camps/consent-register/export-history/downloads/exports/route.ts',mocks);
  const logExportRequest=(extra={})=>readLogExports({
    nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...extra})),
  });
  allowed=false;
  const beforeLogExports=calls;
  assert.equal((await logExportRequest({page:'10001'})).status,400);
  assert.equal((await logExportRequest({camp:'bad'})).status,400);
  for(const filters of [{from:'2026-02-30'},{through:'0000-12-31'},{from:'2026-11-30',through:'2026-11-01'},{exporter:'bad'}]){
    assert.equal((await logExportRequest(filters)).status,400);
  }
  assert.equal((await logExportRequest()).status,401);
  assert.equal(calls,beforeLogExports);
  allowed=true;
  dbResult={data:{records:[{id:exporter,exportedBy:'Nurse A',exportedAt:'2026-11-01T09:00:00Z',
    from:'2026-10-01',through:null,downloader:'Nurse B',entries:3}],hasMore:false,exporters:[{id:exporter,label:'Nurse A'}]}};
  assert.deepEqual(await (await logExportRequest()).json(),dbResult.data);
  assert.deepEqual([received.args.p_from,received.args.p_through,received.args.p_exporter],[null,null,null]);
  const filters={from:'2026-11-01',through:'2026-11-07',exporter};
  assert.deepEqual(await (await logExportRequest({...filters,page:'1',p_actor:'spoofed'})).json(),dbResult.data);
  assert.deepEqual(received,{name:'academyos_medical_camp_download_log_exports',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:1,
    p_from:filters.from,p_through:filters.through,p_exporter:filters.exporter,
  }});
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:{records:['Undisclosed file'],exporters:['Undisclosed name']},error:{code,message:'Fixture error'}};
    const response=await logExportRequest(filters);
    assert.equal(response.status,status);
    const problem=await response.json();
    assert.equal(problem.records,undefined);
    assert.equal(problem.exporters,undefined);
  }
  const logExportCsvRequest=(extra={},requestOrigin=origin)=>exportLogExports({
    method:'POST',nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...extra})),
    headers:new Headers({origin:requestOrigin}),
  });
  allowed=false;
  const beforeHistoryCsv=calls;
  assert.equal((await logExportCsvRequest(filters,'https://other.example')).status,403);
  assert.equal((await logExportCsvRequest({from:'2026-02-30'})).status,400);
  assert.equal((await logExportCsvRequest({exporter:'bad'})).status,400);
  assert.equal((await logExportCsvRequest(filters)).status,401);
  assert.equal(calls,beforeHistoryCsv);
  allowed=true;
  dbResult={data:[
    {id:'hidden-id',exportedBy:'=Nurse, "रवि"',exportedAt:'2026-11-01T00:00:00+05:30',
      from:'2026-10-02',through:null,downloader:'@Nurse P',entries:0},
    {id:'another-hidden-id',exportedBy:'Staff ID retired',exportedAt:'2026-11-01T01:00:00Z',
      from:null,through:'2026-10-31',downloader:null,entries:14},
  ]};
  const logExportCsv=await logExportCsvRequest({...filters,page:'4',p_actor:'spoofed'});
  assert.deepEqual(received,{name:'academyos_medical_camp_download_log_exports',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:null,
    p_from:filters.from,p_through:filters.through,p_exporter:filters.exporter,p_csv:true,
  }});
  assert.equal(logExportCsv.status,200);
  assert.equal(logExportCsv.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(logExportCsv.headers.get('cache-control'),'private, no-store');
  assert.equal(logExportCsv.headers.get('x-content-type-options'),'nosniff');
  assert.equal(logExportCsv.headers.get('content-disposition'),'attachment; filename="vaccination-consent-download-log-export-history-'+camp+'.csv"');
  const logExportHeader='"Exported by","Exported at (UTC)","Original filter: download date from","Original filter: download date through","Original filter: downloaded by","Entries included"\r\n';
  assert.equal(Buffer.from(await logExportCsv.arrayBuffer()).toString('utf8'),'\ufeff'+logExportHeader+
    '"\'=Nurse, ""रवि""","2026-10-31T18:30:00.000Z","2026-10-02","","\'@Nurse P","0"\r\n'+
    '"Staff ID retired","2026-11-01T01:00:00.000Z","","2026-10-31","All downloaders","14"\r\n');
  dbResult={data:[]};
  assert.equal(await (await logExportCsvRequest()).text(),logExportHeader);
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:[{exportedBy:'Undisclosed staff'}],error:{code,message:'Fixture error'}};
    const response=await logExportCsvRequest();
    assert.equal(response.status,status);
    assert.equal(response.headers.get('content-disposition'),null);
    assert(!(await response.text()).includes('Undisclosed staff'));
  }
  const {GET:readHistoryCsvDownloads,POST:exportHistoryCsvDownloads}=load(
    'src/app/api/staff/medical-room/camps/consent-register/export-history/downloads/exports/downloads/route.ts',mocks
  );
  const historyCsvDownloadsRequest=(extra={})=>readHistoryCsvDownloads({
    nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...extra})),
  });
  allowed=false;
  const beforeCsvDownloads=calls;
  for(const input of [{camp:'bad'},{page:'-1'},{page:'10001'},{campus:''}]){
    assert.equal((await historyCsvDownloadsRequest(input)).status,400);
  }
  for(const filters of [{from:'2026-02-30'},{through:'0000-12-31'},{from:'2026-11-30',through:'2026-11-01'},{downloader:'invalid'}]){
    assert.equal((await historyCsvDownloadsRequest(filters)).status,400);
  }
  assert.equal((await historyCsvDownloadsRequest()).status,401);
  assert.equal(calls,beforeCsvDownloads);
  allowed=true;
  dbResult={data:{records:[{id:exporter,downloadedBy:'Nurse A',downloadedAt:'2026-11-01T00:00:00Z',from:null,through:null,
    exporter:'Nurse B',rows:0}],hasMore:false,downloaders:[{id:exporter,label:'Nurse A'}]}};
  assert.deepEqual(await (await historyCsvDownloadsRequest()).json(),dbResult.data);
  assert.deepEqual([received.args.p_from,received.args.p_through,received.args.p_downloader],[null,null,null]);
  const downloadFilters={from:'2026-11-01',through:'2026-11-07',downloader:exporter};
  assert.deepEqual(await (await historyCsvDownloadsRequest({...downloadFilters,page:'3',p_actor:'spoofed'})).json(),dbResult.data);
  assert.deepEqual(received,{name:'academyos_medical_camp_log_export_csv_downloads',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:3,
    p_from:downloadFilters.from,p_through:downloadFilters.through,p_downloader:downloadFilters.downloader,
  }});
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:{records:['Undisclosed CSV download'],downloaders:['Undisclosed name']},error:{code,message:'Fixture error'}};
    const response=await historyCsvDownloadsRequest(downloadFilters);
    assert.equal(response.status,status);
    const problem=await response.json();
    assert.equal(problem.records,undefined);
    assert.equal(problem.downloaders,undefined);
  }
  const historyCsvDownloadExportRequest=(extra={},requestOrigin=origin)=>exportHistoryCsvDownloads({
    method:'POST',nextUrl:new URL(origin+'/?'+new URLSearchParams({camp,workspaceId,campus:'north',...extra})),
    headers:new Headers({origin:requestOrigin}),
  });
  allowed=false;
  const beforeCsvDownloadsExport=calls;
  assert.equal((await historyCsvDownloadExportRequest(downloadFilters,'https://other.example')).status,403);
  assert.equal((await historyCsvDownloadExportRequest({from:'2026-02-30'})).status,400);
  assert.equal((await historyCsvDownloadExportRequest({downloader:'invalid'})).status,400);
  assert.equal((await historyCsvDownloadExportRequest(downloadFilters)).status,401);
  assert.equal(calls,beforeCsvDownloadsExport);
  allowed=true;
  dbResult={data:[
    {id:'hidden-id',downloadedBy:'=Nurse, "रवि"',downloadedAt:'2026-11-01T00:00:00+05:30',
      from:'2026-10-02',through:null,exporter:'@Nurse P',rows:0},
    {id:'another-hidden-id',downloadedBy:'Staff ID retired',downloadedAt:'2026-11-01T01:00:00Z',
      from:null,through:'2026-10-31',exporter:null,rows:17},
  ]};
  const downloadsCsv=await historyCsvDownloadExportRequest({...downloadFilters,page:'4',p_actor:'spoofed'});
  assert.deepEqual(received,{name:'academyos_medical_camp_log_export_csv_downloads',args:{
    p_workspace:workspaceId,p_campus:'north',p_camp:camp,p_actor:'staff-user',p_member:'medical',p_revision:2,p_page:null,
    p_from:downloadFilters.from,p_through:downloadFilters.through,p_downloader:downloadFilters.downloader,p_csv:true,
  }});
  assert.equal(downloadsCsv.status,200);
  assert.equal(downloadsCsv.headers.get('content-type'),'text/csv; charset=utf-8');
  assert.equal(downloadsCsv.headers.get('cache-control'),'private, no-store');
  assert.equal(downloadsCsv.headers.get('x-content-type-options'),'nosniff');
  assert.equal(downloadsCsv.headers.get('content-disposition'),'attachment; filename="vaccination-consent-history-csv-downloads-'+camp+'.csv"');
  const historyDownloadsHeader='"Downloaded by","Downloaded at (UTC)","Original filter: export date from","Original filter: export date through","Original filter: exported by","Rows included"\r\n';
  assert.equal(Buffer.from(await downloadsCsv.arrayBuffer()).toString('utf8'),'\ufeff'+historyDownloadsHeader+
    '"\'=Nurse, ""रवि""","2026-10-31T18:30:00.000Z","2026-10-02","","\'@Nurse P","0"\r\n'+
    '"Staff ID retired","2026-11-01T01:00:00.000Z","","2026-10-31","All exporters","17"\r\n');
  dbResult={data:[]};
  assert.equal(await (await historyCsvDownloadExportRequest()).text(),historyDownloadsHeader);
  for(const [code,status] of [['42501',403],['40001',409],['23514',503]]){
    dbResult={data:[{downloadedBy:'Undisclosed staff'}],error:{code,message:'Fixture error'}};
    const response=await historyCsvDownloadExportRequest();
    assert.equal(response.status,status);
    assert.equal(response.headers.get('content-disposition'),null);
    assert(!(await response.text()).includes('Undisclosed staff'));
  }
  console.log('PASS history download-log CSV headers, original filters, UTC timestamps and audit failure.');
  console.log('PASS history CSV download reader, authorized scope, request validation and audit failure.');
  console.log('PASS log export history CSV identity, headers, original filters, UTF-8 and audit failure.');
  console.log('PASS download log export history validation, trusted identity and fail-closed responses.');
  console.log('PASS filtered download log CSV headers, original filters, UTC timestamps, UTF-8 and audit failure.');
  console.log('PASS download log route validation, trusted viewer identity and fail-closed responses.');
  console.log('PASS filtered history CSV route, server identity, applied range, UTC timestamps and failed audit responses.');
  console.log('PASS scoped CSV route, full roster, UTF-8, quoted fields, formula protection, audit errors and empty exports.');
})().catch(error=>{console.error(error);process.exitCode=1});
