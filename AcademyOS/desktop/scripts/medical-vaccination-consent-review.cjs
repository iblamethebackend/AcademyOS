// Run from the desktop project with @electric-sql/pglite installed or PGLITE_MODULE set to its entry point.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const key = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,other,north,south,principal,director,guardian,student,owner,addRole,teacher,link,studentLink,otherLink,wrongLink] =
  Array.from({length:15},(_,i)=>key(i+1));
const members = [
  ['north',north,'Medical Room'],['south',south,'Medical Room'],['principal',principal,'Principal'],
  ['director',director,'Director'],['add',addRole,'Teacher'],['teacher',teacher,'Health & wellbeing'],['owner',owner,'School Admin'],
].map(([id,user,role])=>({id, user, role, name:id==='north'?'Nurse Patel':id==='add'?'Nurse Khan':id, email:id+'@example.test', status:'Active'}));
const config = {
  school:{timezone:'Asia/Kolkata'},brand:{parentPortal:true},members,
  campuses:[{id:'north',name:'North Campus',staffIds:['north','principal','add','teacher','owner']},
    {id:'south',name:'South Campus',staffIds:['south']}],
  students:[{id:'ami',name:'Ami Test',admissionNo:'NT-01'},{id:'sam',name:'Sam Test',admissionNo:'ST-01'}],
  classes:[{campusId:'north',studentIds:['ami']},{campusId:'south',studentIds:['sam']}],
  roleAssignments:[{memberId:'add',userId:addRole,roles:['Medical Room']}],
};
const migration = name => fs.readFileSync('supabase/migrations/'+name,'utf8');
function func(source,name) {
  const prefix='create function public.'+name+'(';
  const start=source.indexOf(prefix);
  assert(start>=0,name);
  return source.slice(start,source.indexOf('$$;',start)+3);
}
async function main() {
  const db=new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;"
      +"create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);"
      +"create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);"
      +"create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,role text,user_id uuid,email text,accepted_at timestamptz,revoked_at timestamptz);");
    const approvals=migration('20261126021900_shared_approvals.sql');
    await db.exec(func(approvals,'academyos_approval_member')+func(approvals,'academyos_approval_campuses'));
    await db.exec(func(migration('20261126012000_school_certificates.sql'),'academyos_certificate_campus'));
    await db.exec(func(migration('20261126060000_performing_arts_assets.sql'),'academyos_department_asset_borrowers'));
    await db.exec(migration('20261130160000_medical_room.sql'));
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,other,owner,config]);
    for(const m of members.filter(m=>m.id!=='owner')) {
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,m.id,m.user,m.email]);
    }
    for(const [id,workspace,child,role,user,email] of [
      [link,school,'ami','guardian',guardian,'guardian@example.test'],
      [wrongLink,school,'sam','guardian',student,'student@example.test'],
      [studentLink,school,'ami','student',guardian,'guardian@example.test'],
      [otherLink,other,'ami','guardian',guardian,'guardian@example.test'],
    ]) await db.query('insert into public.academyos_family_links values($1,$2,$3,$4,$5,$6,now(),null)',[id,workspace,child,role,user,email]);

    for(const name of [
      '20261130170000_medical_health_profiles.sql','20261130200000_medical_camps.sql',
      '20261130210000_medical_camp_attendance.sql','20261130220000_medical_camp_guardian_history.sql',
      '20261130230000_medical_vaccination_notifications.sql','20261201000000_medical_vaccination_consent.sql',
      '20261201010000_medical_camp_consent_register.sql','20261201020000_medical_camp_consent_csv.sql',
    ]) await db.exec(migration(name));
    const camp=key(60), southCamp=key(61), healthCamp=key(62), secondGuardian=key(63), secondLink=key(64);
    for(const [id,campus,kind] of [[camp,'north','vaccination'],[southCamp,'south','vaccination'],[healthCamp,'north','health']]){
      await db.query("insert into public.academyos_medical_camps(id,workspace_id,campus_id,kind,title,venue,camp_on,starts_at,ends_at,created_by,updated_by) values($1,$2,$3,$4,'Camp','Clinic',current_date+1,'00:00','23:59:59.999999',$5,$5)",[id,school,campus,kind,north]);
    }
    await db.query("insert into public.academyos_family_links values($1,$2,'ami','guardian',$3,'second@example.test',now(),null)",[secondLink,school,secondGuardian]);
    const call=async(name,args)=>(await db.query('select public.academyos_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result;
    const first=[link,guardian,'guardian@example.test'],second=[secondLink,secondGuardian,'second@example.test'];
    const list=(identity=first)=>call('guardian_camp_consents',identity);
    const decide=(decision,revision=0,identity=first,id=camp,version=1)=>call('set_guardian_camp_consent',[...identity,id,version,revision,decision]);
    const staff=(child='ami',campus='north')=>call('medical_student_consent',[school,1,north,'north',campus,camp,child]);
    const attendance=(status,revision=0,id=camp)=>call('write_medical_camp_attendance',[school,1,north,'north','north',id,'ami',revision,status,'','']);
    const register=(status='all',page=0,campus='north',id=camp,actor=north,member='north',workspace=school)=>
      call('medical_camp_consent_register',[workspace,1,actor,member,campus,id,status,page]);
    const exportCsv=(campus='north',id=camp,actor=north,member='north',workspace=school)=>
      call('export_medical_camp_consent',[workspace,1,actor,member,campus,id]);
    const history=(page=0,campus='north',id=camp,actor=north,member='north',workspace=school)=>
      call('medical_camp_export_history',[workspace,1,actor,member,campus,id,page]);
    const filteredHistory=(from=null,through=null,exporter=null,page=0,campus='north',id=camp)=>
      call('medical_camp_export_history',[school,1,north,'north',campus,id,page,from,through,exporter]);
    const historyCsv=({from=null,through=null,exporter=null,campus='north',id=camp,actor=north,member='north',workspace=school}={})=>
      call('medical_camp_export_history',[workspace,1,actor,member,campus,id,null,from,through,exporter,true]);
    const alert=()=>call('read_guardian_vaccination_alert',first);

    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_vaccination_consents'),{code:'42501'});
      await assert.rejects(db.exec('select * from public.academyos_vaccination_consent_audit'),{code:'42501'});
      await assert.rejects(db.exec('select * from public.academyos_vaccination_consent_exports'),{code:'42501'});
      if(role!=='service_role'){
        await assert.rejects(exportCsv(),{code:'42501'});
        await assert.rejects(list(),{code:'42501'});
        await assert.rejects(register(),{code:'42501'});
      }
    }
    assert.deepEqual((await list()).records.map(r=>[r.id,r.decision]),[[camp,'pending']]);
    assert.equal(await list([studentLink,...first.slice(1)]),null);
    assert.equal(await list([link,student,'student@example.test']),null);
    assert.equal(await list([link,guardian,'different@example.test']),null);
    assert.deepEqual((await list([otherLink,...first.slice(1)])).records,[]);
    assert.equal(await decide('approved',0,first,southCamp),false);
    assert.equal(await decide('approved',0,first,healthCamp),false);
    await assert.rejects(staff('sam'),{code:'42501'});
    await assert.rejects(staff('ami','south'),{code:'42501'});
    const pendingStudent={id:'ami',name:'Ami Test',reference:'NT-01',status:'pending'};
    assert.deepEqual(await register(),{records:[pendingStudent],hasMore:false});
    assert.deepEqual(await register('approved'),{records:[],hasMore:false});
    await assert.rejects(register('invalid'),{code:'22023'});
    await assert.rejects(register('all',-1),{code:'22023'});
    await assert.rejects(register('all',0,'north',healthCamp),{code:'40001'});
    await assert.rejects(register('all',0,'south',southCamp),{code:'42501'});
    await assert.rejects(register('all',0,'north',southCamp),{code:'42501'});
    await assert.rejects(register('all',0,'north',camp,teacher,'teacher'),{code:'42501'});
    await assert.rejects(register('all',0,'north',camp,north,'north',other),{code:'42501'});
    await assert.rejects(exportCsv('south',southCamp),{code:'42501'});
    await assert.rejects(exportCsv('north',southCamp),{code:'42501'});
    await assert.rejects(exportCsv('north',camp,teacher,'teacher'),{code:'42501'});
    await assert.rejects(exportCsv('north',camp,north,'north',other),{code:'42501'});
    await assert.rejects(exportCsv('north',healthCamp),{code:'40001'});
    assert.equal(await decide('approved'),true);
    assert.equal((await register('approved')).records[0].status,'approved');
    assert.deepEqual(await staff(),{status:'approved'});
    await assert.rejects(decide('declined',0),{code:'40001'});
    await decide('declined',0,second);
    assert.deepEqual(await staff(),{status:'declined'});
    assert.deepEqual(await exportCsv(),[{name:'Ami Test',reference:'NT-01',status:'declined'}]);
    assert.equal((await register('declined')).records[0].status,'declined');
    assert.equal((await list()).records[0].decision,'approved');
    await db.exec('reset role');
    // The first CSV predates history support, so this tests the production upgrade path.
    await db.exec(migration('20261201030000_medical_consent_export_history.sql'));
    await db.exec(migration('20261201040000_medical_consent_export_history_filters.sql'));
    await db.exec(migration('20261201050000_medical_consent_export_history_csv.sql'));
    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_vaccination_export_history_reads'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_vaccination_export_history_reads'),{code:'42501'});
      if(role!=='service_role'){
        await assert.rejects(history(),{code:'42501'});
        await assert.rejects(historyCsv(),{code:'42501'});
      }
    }
    await assert.rejects(historyCsv({id:healthCamp}),{code:'40001'});
    await assert.rejects(historyCsv({workspace:other}),{code:'42501'});
    await assert.rejects(historyCsv({campus:'south',id:southCamp}),{code:'42501'});
    await assert.rejects(historyCsv({actor:teacher,member:'teacher'}),{code:'42501'});
    await assert.rejects(historyCsv({from:'2026-11-02',through:'2026-11-01'}),{code:'22023'});
    await assert.rejects(history(-1),{code:'22023'});
    await assert.rejects(history(0,'north',southCamp),{code:'42501'});
    await assert.rejects(history(0,'south',southCamp),{code:'42501'});
    await assert.rejects(history(0,'north',camp,north,'north',other),{code:'42501'});
    for(const [actor,member] of [[director,'director'],[guardian,'north'],[teacher,'teacher'],[south,'north']]){
      await assert.rejects(history(0,'north',camp,actor,member),{code:'42501'});
    }
    await assert.rejects(history(0,'north',healthCamp),{code:'40001'});
    assert.deepEqual(await history(0,'south',southCamp,south,'south'),{records:[],hasMore:false,exporters:[]});
    await db.exec('reset role');
    const emptyRead=(await db.query('select * from public.academyos_vaccination_export_history_reads')).rows;
    assert.equal(emptyRead.length,1);
    assert.deepEqual([emptyRead[0].camp_id,emptyRead[0].actor_id,emptyRead[0].export_ids],[southCamp,south,[]]);
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[link]);
    assert.equal(await list(),null);
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[secondLink]);
    assert.deepEqual(await staff(),{status:'pending'});
    await db.exec('update public.academyos_family_links set revoked_at=null');
    // Start the camp and advance its revision, just as a reschedule would.
    await db.query("update public.academyos_medical_camps set camp_on=(now() at time zone 'Asia/Kolkata')::date,revision=2 where id=$1",[camp]);
    await db.exec('set role service_role');
    assert.deepEqual(await staff(),{status:'pending'});
    assert.deepEqual((await register('pending')).records,[pendingStudent]);
    await assert.rejects(decide('approved'),{code:'40001'});
    await attendance('attended');
    await assert.rejects(attendance('vaccinated',1),{code:'40001'});
    assert.deepEqual(await alert(),{alert:null});
    await decide('approved',0,first,camp,2);
    await decide('declined',0,second,camp,2);
    await assert.rejects(attendance('vaccinated',1),{code:'40001'});
    await decide('approved',1,second,camp,2);
    await attendance('vaccinated',1);
    assert.equal((await alert()).alert.campId,camp);
    assert.equal((await list()).records[0].recorded,true);
    await assert.rejects(decide('declined',1,first,camp,2),{code:'40001'});
    await db.exec('reset role');
    // Exercise a two-page roster, including students without links or attendance.
    for(let i=1;i<=21;i++){
      const id='fixture-'+String(i).padStart(2,'0');
      config.students.push({id,name:'Fixture '+i,admissionNo:id});
      config.classes[0].studentIds.push(id);
    }
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,config]);
    const auditId=(await db.query('select max(id) as last from public.academyos_vaccination_consent_audit')).rows[0].last;
    const firstPage=await register('pending'),lastPage=await register('pending',1);
    assert.equal(firstPage.records.length,20);assert.equal(firstPage.hasMore,true);
    assert.equal(lastPage.records.length,1);assert.equal(lastPage.hasMore,false);
    const ids=firstPage.records.concat(lastPage.records).map(row=>row.id).sort();
    assert.equal(new Set(ids).size,21);
    const disclosed=await db.query("select student_id from public.academyos_vaccination_consent_audit where id>$1 and camp_id=$2 and camp_revision=2 and actor_id=$3 and purpose='staff_read' and status='pending' order by student_id",[auditId,camp,north]);
    assert.deepEqual(disclosed.rows.map(row=>row.student_id),ids);
    await db.exec('set role service_role');
    const exported=await exportCsv('north',camp,addRole,'add');
    assert.equal(exported.length,22);
    assert.deepEqual(exported[0],{name:'Ami Test',reference:'NT-01',status:'approved'});
    assert(exported.slice(1).every(row=>row.status==='pending'));
    await db.exec('reset role');
    const events=()=>db.query("select * from public.academyos_vaccination_consent_exports order by exported_at");
    const eventRows=(await events()).rows;
    assert.equal(eventRows.length,2);
    const event=eventRows[1];
    assert.deepEqual([event.workspace_id,event.campus_id,event.camp_id,event.camp_revision,event.actor_id,event.member_id],
      [school,'north',camp,2,addRole,'add']);
    const logged=await db.query('select student_id,status from public.academyos_vaccination_consent_audit where export_id=$1 order by student_id',[event.id]);
    assert.deepEqual(logged.rows,[{student_id:'ami',status:'approved'},...ids.map(id=>({student_id:id,status:'pending'}))]);
    // Even a header-only CSV has its own export event.
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{students}','[]') where id=$1",[school]);
    assert.deepEqual(await exportCsv(),[]);
    assert.equal((await events()).rows.length,3);
    // A renamed exporter, a rescheduled camp, and a changed roster must preserve the original export facts.
    config.members[0].name='New display name';
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,config]);
    const allEvents=(await events()).rows.reverse();
    const result=await history(0,'north',camp,addRole,'add');
    assert.equal(result.hasMore,false);
    assert.deepEqual(result.records.map(r=>[r.id,r.exporter,r.students,new Date(r.exportedAt).toISOString()]),
      allEvents.map((e,i)=>[e.id,['Nurse Patel','Nurse Khan','Nurse Patel'][i],[0,22,1][i],new Date(e.exported_at).toISOString()]));
    assert.deepEqual(Object.keys(result.records[0]).sort(),['exportedAt','exporter','id','students']);
    const reads=()=>db.query('select r.*,filter_from::text as from_day,filter_through::text as through_day from public.academyos_vaccination_export_history_reads r order by read_at desc,id desc');
    const read=(await reads()).rows[0];
    assert.deepEqual([read.workspace_id,read.campus_id,read.camp_id,read.actor_id,read.member_id,read.page,read.export_ids],
      [school,'north',camp,addRole,'add',0,result.records.map(r=>r.id)]);
    assert.equal(read.action,'view');
    await db.exec('begin');
    await exportCsv('south',southCamp,south,'south');
    await db.query("update public.academyos_medical_camps set status='cancelled' where id=$1",[southCamp]);
    const cancelledHistory=await history(0,'south',southCamp,south,'south');
    assert.deepEqual(cancelledHistory.records.map(r=>[r.exporter,r.students]),[['south',1]]);
    assert.deepEqual(await historyCsv({campus:'south',id:southCamp,actor:south,member:'south'}),cancelledHistory.records);
    assert.deepEqual(await history(),result);
    const foreignChoice=cancelledHistory.exporters[0].id;
    const unknownExporter=await filteredHistory(null,null,foreignChoice);
    assert.deepEqual(unknownExporter.records,[]);
    assert.deepEqual(unknownExporter.exporters,result.exporters);
    assert.deepEqual(await historyCsv({exporter:foreignChoice}),[]);

    await db.query(`insert into public.academyos_vaccination_consent_exports(workspace_id,campus_id,camp_id,camp_revision,actor_id,member_id,exported_at)
      select $1,'north',$2,2,$3,'retired-member',current_timestamp+interval '1 day' from generate_series(1,20)`,[school,camp,north]);
    const recent=await history(), older=await history(1);
    assert.equal(recent.hasMore,true);
    assert.equal(recent.records.length,20);
    assert(recent.records.every(r=>r.exporter==='Staff ID retired-member'&&r.students===0));
    assert.equal(new Set(recent.records.map(r=>r.id)).size,20);
    assert.deepEqual(older.records,result.records);
    assert.equal(older.hasMore,false);
    const pageAudits=(await reads()).rows.filter(audit=>audit.camp_id===camp&&audit.action==='view');
    for(const [page,items] of [[0,recent.records],[1,older.records]]){
      const ids=items.map(row=>row.id);
      assert(pageAudits.some(audit=>audit.page===page&&audit.export_ids.length===ids.length&&
        audit.export_ids.every((id,index)=>id===ids[index])));
    }
    const northOption=result.exporters.find(person=>person.label==='Nurse Patel').id;
    const filteredFirst=await filteredHistory(null,null,northOption);
    const filteredSecond=await filteredHistory(null,null,northOption,1);
    assert.equal(filteredFirst.hasMore,true);
    assert.equal(filteredSecond.hasMore,false);
    assert.deepEqual(filteredSecond.records.map(row=>row.id),[allEvents[0].id,allEvents[2].id]);
    const beforeDownload=(await reads()).rows.length;
    const bulk=await historyCsv({exporter:northOption,actor:addRole,member:'add'});
    assert.deepEqual(bulk,[...filteredFirst.records,...filteredSecond.records]);
    assert.equal(bulk.length,22);
    const afterDownload=(await reads()).rows;
    assert.equal(afterDownload.length,beforeDownload+1);
    const audit=afterDownload[0];
    assert.deepEqual([audit.action,audit.workspace_id,audit.campus_id,audit.camp_id,audit.actor_id,audit.member_id,audit.page,
      audit.filter_exporter,audit.export_ids,audit.exporter_option_sources],
      ['csv_export',school,'north',camp,addRole,'add',null,northOption,bulk.map(row=>row.id),[]]);
    // Downloading the history must never create another register export in the history itself.
    assert.deepEqual((await history()).records,recent.records);
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{campuses,0,staffIds}','[]') where id=$1",[school]);
    await assert.rejects(historyCsv({exporter:northOption}),{code:'42501'});
    await db.exec('rollback');
    await assert.rejects(filteredHistory(null,null,foreignChoice,0,'south',southCamp),{code:'42501'});
    await assert.rejects(filteredHistory('2026-11-02','2026-11-01'),{code:'22023'});
    // Exercise both local midnights of a 25-hour day, including two different exporters with the same name.
    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{school,timezone}',to_jsonb('America/New_York'::text)) where id=$1",[school]);
    const [northLast,relief,firstNorth]=allEvents;
    for(const [id,ts] of [[firstNorth.id,'2026-11-01T03:59:59.999Z'],[relief.id,'2026-11-01T04:00:00Z'],[northLast.id,'2026-11-02T04:59:59.999Z']]){
      await db.query('update public.academyos_vaccination_consent_exports set exported_at=$2 where id=$1',[id,ts]);
    }
    const followingDay=key(101);
    await db.query(`insert into public.academyos_vaccination_consent_exports(id,workspace_id,campus_id,camp_id,camp_revision,actor_id,member_id,exported_at,exporter_name)
      values($1,$2,'north',$3,2,$4,'add','2026-11-02T05:00:00Z','Nurse Patel')`,[followingDay,school,camp,addRole]);
    await db.exec('set local role service_role');
    const day='2026-11-01';
    const dateOnly=await filteredHistory(day,day);
    assert.deepEqual(dateOnly.records.map(row=>row.id),[northLast.id,relief.id]);
    assert.deepEqual(dateOnly.exporters,[{id:relief.id,label:'Nurse Patel (add)'},{id:firstNorth.id,label:'Nurse Patel (north)'}]);
    assert.deepEqual((await filteredHistory(day)).records.map(row=>row.id),[followingDay,northLast.id,relief.id]);
    assert.deepEqual((await filteredHistory(null,day)).records.map(row=>row.id),[northLast.id,relief.id,firstNorth.id]);
    const combined=await filteredHistory(day,day,relief.id);
    assert.deepEqual(combined.records.map(row=>[row.id,row.exporter,row.students]),[[relief.id,'Nurse Khan',22]]);

    assert.deepEqual((await filteredHistory('2026-11-03',null,relief.id)).records,[]);
    await db.exec('reset role');
    const [noMatchLog,combinedLog]=(await reads()).rows;
    assert.deepEqual(noMatchLog.export_ids,[]);
    assert.deepEqual(noMatchLog.exporter_option_sources,[followingDay,northLast.id]);
    assert.deepEqual([combinedLog.from_day,combinedLog.through_day,
      combinedLog.filter_exporter,combinedLog.export_ids,combinedLog.exporter_option_sources],
      [day,day,relief.id,[relief.id],[followingDay,northLast.id]]);
    await db.exec('set local role service_role');
    assert.deepEqual(await historyCsv({from:day,through:day,exporter:relief.id}),combined.records);
    assert.deepEqual(await historyCsv({from:'2026-11-03',exporter:relief.id}),[]);
    await db.exec('reset role');
    const [emptyCsv,filteredCsv]=(await reads()).rows;
    assert.deepEqual([emptyCsv.action,emptyCsv.from_day,emptyCsv.export_ids],['csv_export','2026-11-03',[]]);
    assert.deepEqual([filteredCsv.action,filteredCsv.from_day,filteredCsv.through_day,filteredCsv.filter_exporter,filteredCsv.export_ids],
      ['csv_export',day,day,relief.id,[relief.id]]);
    await db.exec('rollback');
    // Upgrade a download from before the log stored display names.
    const selected = result.exporters.find(person=>person.label==='Nurse Khan').id;
    await historyCsv({exporter:selected});
    const legacy = (await reads()).rows[0];
    await db.exec(migration('20261201060000_medical_consent_history_download_log.sql'));
    const downloadLog = (page=0,campus='north',id=camp,actor=north,member='north',workspace=school) =>
      call('medical_camp_download_log',[workspace,1,actor,member,campus,id,page]);
    const logReads = async () => (await db.query('select * from public.academyos_vaccination_download_log_reads order by read_at desc,id desc')).rows;
    // A read that predates filter options must retain its original audit semantics.
    await downloadLog();
    await db.exec(migration('20261201070000_medical_consent_download_log_filters.sql'));
    await db.exec(migration('20261201080000_medical_consent_download_log_csv.sql'));
    const priorLogRead = (await logReads())[0];
    assert.deepEqual([priorLogRead.action,priorLogRead.page,priorLogRead.downloader_options],['view',0,null]);
    const downloadLogCsv = ({from=null,through=null,downloader=null,campus='north',id=camp,actor=north,member='north',workspace=school,page=null}={}) =>
      call('medical_camp_download_log',[workspace,1,actor,member,campus,id,page,from,through,downloader,true]);
    const filteredLog = (from,through,downloader,page=0,campus='north',id=camp,actor=north,member='north') =>
      call('medical_camp_download_log',[school,1,actor,member,campus,id,page,from,through,downloader]);
    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_vaccination_download_log_reads'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_vaccination_download_log_reads'),{code:'42501'});
      if(role!=='service_role'){
        await assert.rejects(downloadLog(),{code:'42501'});
        await assert.rejects(downloadLogCsv(),{code:'42501'});
      }
    }
    for(const [actor,member] of [[director,'director'],[guardian,'north'],[south,'north'],[teacher,'teacher']]){
      await assert.rejects(downloadLog(0,'north',camp,actor,member),{code:'42501'});
    }
    await assert.rejects(downloadLog(0,'south',southCamp),{code:'42501'});
    await assert.rejects(downloadLog(0,'north',southCamp),{code:'42501'});
    await assert.rejects(downloadLog(0,'north',camp,north,'north',other),{code:'42501'});
    await assert.rejects(downloadLog(0,'north',healthCamp),{code:'40001'});
    await assert.rejects(downloadLog(-1),{code:'22023'});
    for(const unauthorized of [{campus:'south',id:southCamp},{id:southCamp},{actor:director,member:'director'},{workspace:other}]){
      await assert.rejects(downloadLogCsv(unauthorized),{code:'42501'});
    }
    await assert.rejects(downloadLogCsv({id:healthCamp}),{code:'40001'});
    await assert.rejects(downloadLogCsv({page:0}),{code:'22023'});
    assert.deepEqual(await downloadLog(0,'south',southCamp,south,'south'),{records:[],hasMore:false,downloaders:[]});
    await db.exec('reset role');
    assert.deepEqual((await logReads()).filter(a=>a.id!==priorLogRead.id).map(a=>[a.workspace_id,a.campus_id,a.camp_id,a.actor_id,a.member_id,a.page,a.download_ids]),
      [[school,'south',southCamp,south,'south',0,[]]]);
    const oldLog = await downloadLog();
    assert.equal(oldLog.records.length,1);
    const old = oldLog.records[0];
    assert.deepEqual([old.id,old.downloadedBy,old.exporter,old.exports,new Date(old.downloadedAt).toISOString()],
      [legacy.id,'Staff ID north','Nurse Khan (add)',legacy.export_ids.length,new Date(legacy.read_at).toISOString()]);
    await db.exec('begin');
    const unchanged = await historyCsv({exporter:selected,actor:addRole,member:'add'});
    assert.deepEqual(unchanged,(await filteredHistory(null,null,selected)).records);
    const saved = (await reads()).rows.find(d=>d.action==='csv_export');
    assert.deepEqual(saved.exporter_option_sources,[]);
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,4,name}',to_jsonb('Renamed'::text)) where id=$1",[school]);
    const from='2100-01-01',through='2100-01-07';
    for(let i=0;i<20;i++) await historyCsv({from,through,exporter:selected});
    await historyCsv({exporter:foreignChoice});
    const firstLog = await downloadLog(0,'north',camp,addRole,'add');
    const secondLog = await downloadLog(1);
    const csvRows = (await reads()).rows.filter(row=>row.action==='csv_export'&&row.camp_id===camp);
    assert.deepEqual([firstLog.records.length,firstLog.hasMore,secondLog.records.length,secondLog.hasMore],[20,true,3,false]);
    assert.deepEqual([...firstLog.records,...secondLog.records].map(d=>d.id),csvRows.map(d=>d.id));
    assert.deepEqual(firstLog.records[0].exporter,'Unavailable exporter');
    assert.equal(firstLog.records[1].exports,0);
    assert.deepEqual([firstLog.records[1].from,firstLog.records[1].through,firstLog.records[1].exporter],[from,through,'Nurse Khan']);
    const named = secondLog.records.find(d=>d.id===saved.id);
    assert.deepEqual([named.downloadedBy,named.exporter,named.from,named.through,named.exports],['Nurse Khan (add)','Nurse Khan',null,null,unchanged.length]);
    assert.deepEqual(Object.keys(named).sort(),['downloadedAt','downloadedBy','exporter','exports','from','id','through']);
    assert.deepEqual((await logReads()).slice(0,2).map(a=>[a.page,a.actor_id,a.download_ids]),
      [[1,north,secondLog.records.map(d=>d.id)],[0,addRole,firstLog.records.map(d=>d.id)]]);
    await historyCsv({});
    const unfiltered = (await downloadLog()).records[0];
    const byNorth = await filteredLog(null,null,legacy.id);
    const byNorthNext = await filteredLog(null,null,legacy.id,1);
    assert.deepEqual([byNorth.hasMore,byNorthNext.hasMore],[true,false]);
    assert.deepEqual([...byNorth.records,...byNorthNext.records].map(d=>d.id),
      (await reads()).rows.filter(row=>row.action==='csv_export' && row.camp_id===camp && row.actor_id===north).map(d=>d.id));
    const allNorthPages = await downloadLogCsv({downloader:legacy.id,actor:addRole,member:'add'});
    assert(allNorthPages.length>20);
    assert.deepEqual(allNorthPages,[...byNorth.records,...byNorthNext.records]);
    const csvAudit = (await logReads())[0];
    assert.deepEqual([
      csvAudit.action,csvAudit.page,csvAudit.workspace_id,csvAudit.campus_id,csvAudit.camp_id,
      csvAudit.actor_id,csvAudit.member_id,csvAudit.filter_downloader,csvAudit.download_ids,csvAudit.downloader_options,
    ],['csv_export',null,school,'north',camp,addRole,'add',legacy.id,allNorthPages.map(d=>d.id),{}]);
    assert.deepEqual(await downloadLogCsv({downloader:legacy.id}),allNorthPages);

    const otherCamp=key(303);
    await db.query(`insert into public.academyos_medical_camps(id,workspace_id,campus_id,kind,title,venue,camp_on,starts_at,ends_at,created_by,updated_by)
      select $1,workspace_id,campus_id,kind,'Second clinic',venue,camp_on,starts_at,ends_at,created_by,updated_by from public.academyos_medical_camps where id=$2`,[otherCamp,camp]);
    await historyCsv({id:otherCamp});
    const anotherCampLog=await downloadLog(0,'north',otherCamp);
    assert.equal(anotherCampLog.records.length,1);
    const foreignLogKey=anotherCampLog.downloaders[0].id;
    const sameCampusForeign=await filteredLog(null,null,foreignLogKey);
    assert.equal(sameCampusForeign.records.length,0);
    assert(!sameCampusForeign.downloaders.some(person=>person.id===foreignLogKey));
    assert.deepEqual(await downloadLogCsv({downloader:foreignLogKey}),[]);
    assert.equal((await downloadLog()).records[0].id,unfiltered.id);
    await db.query("update public.academyos_medical_camps set status='cancelled' where id=$1",[otherCamp]);
    assert.equal((await downloadLog(0,'north',otherCamp)).records[0].exports,0);
    assert.deepEqual([unfiltered.from,unfiltered.through,unfiltered.exporter,unfiltered.exports],[null,null,null,3]);
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{campuses,0,staffIds}','[]') where id=$1",[school]);
    await db.exec('savepoint revoked_assignment');
    await assert.rejects(downloadLog(),{code:'42501'});
    await db.exec('rollback to revoked_assignment');
    await assert.rejects(downloadLogCsv(),{code:'42501'});
    await db.exec('rollback');
    await assert.rejects(filteredLog('2026-12-01','2026-11-30',null),{code:'22023'});
    await assert.rejects(filteredLog(null,null,legacy.id,0,'south',southCamp),{code:'42501'});
    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{school,timezone}',to_jsonb('America/New_York'::text)) where id=$1",[school]);
    await db.query('update public.academyos_vaccination_export_history_reads set read_at=$2 where id=$1',[legacy.id,'2026-11-01T03:59:59.999Z']);
    const [open,mid,last,nextDay]=[key(401),key(402),key(403),key(404)];
    for(const [id,user,member,at] of [
      [open,north,'north','2026-11-01T04:00:00Z'],[mid,addRole,'add','2026-11-01T08:00:00Z'],
      [last,north,'north','2026-11-02T04:59:59.999Z'],[nextDay,addRole,'add','2026-11-02T05:00:00Z'],
    ]){
      await db.query(`insert into public.academyos_vaccination_export_history_reads
        (id,workspace_id,campus_id,camp_id,actor_id,member_id,page,action,export_ids,downloader_name,read_at,filter_from)
        values($1,$2,'north',$3,$4,$5,null,'csv_export','{}','Shared name',$6,'2099-01-01')`,[id,school,camp,user,member,at]);
    }
    await historyCsv({campus:'south',id:southCamp,actor:south,member:'south'});
    const southKey=(await downloadLog(0,'south',southCamp,south,'south')).downloaders[0].id;
    await db.exec('set local role service_role');
    const localDay='2026-11-01';
    const onDay=await filteredLog(localDay,localDay,null);
    assert.deepEqual(onDay.records.map(r=>r.id),[last,mid,open]);
    assert.deepEqual(onDay.downloaders,[{id:mid,label:'Shared name (add)'},{id:legacy.id,label:'Shared name (north)'}]);
    assert.deepEqual((await filteredLog(localDay,null,null)).records.map(r=>r.id),[nextDay,last,mid,open]);
    assert.deepEqual((await filteredLog(null,localDay,null)).records.map(r=>r.id),[last,mid,open,legacy.id]);
    assert.deepEqual((await filteredLog(null,null,legacy.id)).records.map(r=>r.id),[last,open,legacy.id]);
    assert.deepEqual((await filteredLog(null,null,southKey)).records,[]);
    const combinedDownloads=await filteredLog(localDay,localDay,mid);
    assert.deepEqual(combinedDownloads.records.map(r=>r.id),[mid]);
    const noDownloads=await filteredLog('2099-01-01',null,mid);
    assert.deepEqual(noDownloads,{records:[],hasMore:false,downloaders:onDay.downloaders});
    const combinedCsv = await downloadLogCsv({from:localDay,through:localDay,downloader:mid});
    assert.deepEqual(combinedCsv,combinedDownloads.records);
    assert.deepEqual([combinedCsv[0].from,combinedCsv[0].through,combinedCsv[0].exporter,combinedCsv[0].exports],['2099-01-01',null,null,0]);
    assert.deepEqual(await downloadLogCsv({from:'2099-01-01',downloader:mid}),[]);
    await db.exec('reset role');
    const csvAudits = (await db.query(`select page,filter_from::text as from_day,filter_through::text as through_day,
      filter_downloader,download_ids,downloader_options from public.academyos_vaccination_download_log_reads
      where action='csv_export' order by read_at desc,id desc`)).rows;
    assert.deepEqual(csvAudits,[
      {page:null,from_day:'2099-01-01',through_day:null,filter_downloader:mid,download_ids:[],downloader_options:{}},
      {page:null,from_day:localDay,through_day:localDay,filter_downloader:mid,download_ids:[mid],downloader_options:{}},
    ]);
    const [noMatchesAudit,combinedAudit]=(await db.query(`select *,filter_from::text as from_day,filter_through::text as through_day
      from public.academyos_vaccination_download_log_reads where action='view' order by read_at desc,id desc limit 2`)).rows;
    for(const audit of [noMatchesAudit,combinedAudit]){
      assert.deepEqual([audit.workspace_id,audit.campus_id,audit.camp_id,audit.actor_id,audit.member_id,audit.page,audit.filter_downloader],
        [school,'north',camp,north,'north',0,mid]);
      assert.deepEqual(audit.downloader_options,{[legacy.id]:last,[mid]:nextDay});
    }
    assert.deepEqual([combinedAudit.from_day,combinedAudit.through_day,combinedAudit.download_ids],[localDay,localDay,[mid]]);
    assert.deepEqual([noMatchesAudit.from_day,noMatchesAudit.through_day,noMatchesAudit.download_ids],['2099-01-01',null,[]]);
    await db.exec('rollback');
    await downloadLogCsv({downloader:legacy.id});
    const oldExport = (await logReads())[0];
    await db.exec(migration('20261201090000_medical_download_log_export_history.sql'));
    const logExportHistory = (page=0,campus='north',id=camp,actor=north,member='north',workspace=school) =>
      call('medical_camp_download_log_exports',[workspace,1,actor,member,campus,id,page]);
    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_vaccination_download_log_export_reads'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_vaccination_download_log_export_reads'),{code:'42501'});
      if(role!=='service_role') await assert.rejects(logExportHistory(),{code:'42501'});
    }
    await assert.rejects(logExportHistory(0,'south',southCamp),{code:'42501'});
    await assert.rejects(logExportHistory(0,'north',southCamp),{code:'42501'});
    await assert.rejects(logExportHistory(0,'north',camp,director,'director'),{code:'42501'});
    await assert.rejects(logExportHistory(0,'north',camp,north,'north',other),{code:'42501'});
    await assert.rejects(logExportHistory(0,'north',healthCamp),{code:'40001'});
    await assert.rejects(logExportHistory(-1),{code:'22023'});
    const beforeExports = await logExportHistory();
    beforeExports.records[0].exportedAt=new Date(beforeExports.records[0].exportedAt).toISOString();
    assert.deepEqual(beforeExports,{records:[{
      id:oldExport.id,exportedBy:'Staff ID north',exportedAt:new Date(oldExport.read_at).toISOString(),from:null,through:null,
      downloader:'Staff ID north',entries:1,
    }],hasMore:false});
    assert.deepEqual(await logExportHistory(0,'south',southCamp,south,'south'),{records:[],hasMore:false});
    await db.exec('reset role');
    await downloadLog();
    for(let i=0;i<20;i++) await downloadLogCsv();
    const newFilters={from:'2100-01-01',through:'2100-01-07',downloader:legacy.id};
    await downloadLogCsv({...newFilters,actor:addRole,member:'add'});
    const expectedExports=(await logReads()).filter(event=>event.action==='csv_export'&&event.camp_id===camp);
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,4,name}',to_jsonb('Renamed again'::text)) where id=$1",[school]);
    await db.exec('set role service_role');
    const firstExports=await logExportHistory(), secondExports=await logExportHistory(1);
    assert.deepEqual([firstExports.hasMore,secondExports.hasMore],[true,false]);
    assert.deepEqual([...firstExports.records,...secondExports.records].map(r=>r.id),expectedExports.map(e=>e.id));
    firstExports.records[0].exportedAt=new Date(firstExports.records[0].exportedAt).toISOString();
    assert.deepEqual(firstExports.records[0],{
      id:expectedExports[0].id,exportedBy:'Nurse Khan (add)',exportedAt:new Date(expectedExports[0].read_at).toISOString(),
      from:newFilters.from,through:newFilters.through,downloader:'Staff ID north',entries:0,
    });
    assert.equal(firstExports.records[1].downloader,null);
    await db.exec('reset role');
    const disclosure=(await db.query(`select workspace_id,campus_id,camp_id,actor_id,member_id,page,export_ids
      from public.academyos_vaccination_download_log_export_reads order by read_at desc,id desc`)).rows;
    assert.deepEqual(disclosure.map(a=>[a.workspace_id,a.campus_id,a.camp_id,a.actor_id,a.member_id,a.page,a.export_ids]),[
      [school,'north',camp,north,'north',1,secondExports.records.map(r=>r.id)],
      [school,'north',camp,north,'north',0,firstExports.records.map(r=>r.id)],
      [school,'south',southCamp,south,'south',0,[]],
      [school,'north',camp,north,'north',0,[oldExport.id]],
    ]);
    await historyCsv({actor:addRole,member:'add'});
    const namedFilter=(await downloadLog()).downloaders.find(person=>person.label==='Renamed again (add)');
    await downloadLogCsv({downloader:namedFilter.id});
    await historyCsv({campus:'south',id:southCamp,actor:south,member:'south'});
    const foreignFilter=(await downloadLog(0,'south',southCamp,south,'south')).downloaders[0].id;
    await downloadLogCsv({downloader:foreignFilter});
    await db.query("update public.academyos_vaccination_export_history_reads set downloader_name='Updated' where id=$1",[namedFilter.id]);
    const latest=(await logExportHistory()).records;
    assert.deepEqual(latest.slice(0,2).map(entry=>[entry.downloader,entry.entries]),[
      ['Unavailable downloader',0],['Renamed again (add)',1],
    ]);

    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{campuses,0,staffIds}','[]') where id=$1",[school]);
    await assert.rejects(logExportHistory(),{code:'42501'});
    await db.exec('rollback');
    const auditCount = async () => (await db.query('select count(*)::int as total from public.academyos_vaccination_download_log_export_reads')).rows[0].total;
    const beforeFilterRollout = await auditCount();
    await db.exec(migration('20261201100000_medical_download_log_export_filters.sql'));
    assert.equal((await db.query('select count(*)::int as total from public.academyos_vaccination_download_log_export_reads where exporter_options is null')).rows[0].total,
      beforeFilterRollout);
    const filterLogExports = (from,through,exporter,page=0,campus='north',id=camp,actor=north,member='north') =>
      call('medical_camp_download_log_exports',[school,1,actor,member,campus,id,page,from,through,exporter]);
    const northOptions=(await logExportHistory()).exporters;
    assert(northOptions.some(person=>person.id===oldExport.id));
    const northFirstPage=await filterLogExports(null,null,oldExport.id);
    const northSecondPage=await filterLogExports(null,null,oldExport.id,1);
    assert.deepEqual([northFirstPage.hasMore,northSecondPage.hasMore],[true,false]);
    assert.deepEqual([...northFirstPage.records,...northSecondPage.records].map(row=>row.id),
      (await logReads()).filter(event=>event.action==='csv_export'&&event.camp_id===camp&&event.actor_id===north).map(event=>event.id));

    await downloadLogCsv({campus:'south',id:southCamp,actor:south,member:'south'});
    const southExporter=(await logExportHistory(0,'south',southCamp,south,'south')).exporters[0].id;
    assert.deepEqual(await filterLogExports(null,null,southExporter),{records:[],hasMore:false,exporters:northOptions});
    await assert.rejects(filterLogExports(null,null,southExporter,0,'south',southCamp),{code:'42501'});
    await assert.rejects(filterLogExports('2026-11-02','2026-11-01',null),{code:'22023'});
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      await assert.rejects(filterLogExports(null,null,oldExport.id),{code:'42501'});
    }
    await db.exec('reset role');
    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{school,timezone}',to_jsonb('America/New_York'::text)) where id=$1",[school]);
    const [beforeOpen,atOpen,beforeClose,atClose]=[key(501),key(502),key(503),key(504)];
    for(const [id,actor,member,at] of [
      [beforeOpen,north,'north','2026-11-01T03:59:59.999Z'],[atOpen,addRole,'add','2026-11-01T04:00:00Z'],
      [beforeClose,north,'north','2026-11-02T04:59:59.999Z'],[atClose,addRole,'add','2026-11-02T05:00:00Z'],
    ]){
      await db.query(`insert into public.academyos_vaccination_download_log_reads
        (id,workspace_id,campus_id,camp_id,actor_id,member_id,action,download_ids,exporter_name,read_at,filter_from)
        values($1,$2,'north',$3,$4,$5,'csv_export','{}','Same name',$6,'2099-01-01')`,[id,school,camp,actor,member,at]);
    }
    const dayFilter='2026-11-01';
    await db.exec('set local role service_role');
    assert.deepEqual((await filterLogExports(dayFilter,dayFilter,null)).records.map(row=>row.id),[beforeClose,atOpen]);
    assert.deepEqual((await filterLogExports(null,dayFilter,null)).records.map(row=>row.id),[beforeClose,atOpen,beforeOpen]);
    assert.deepEqual((await filterLogExports(dayFilter,null,atOpen)).records.slice(-2).map(row=>row.id),[atClose,atOpen]);
    const combinedExportHistory=await filterLogExports(dayFilter,dayFilter,atOpen);
    assert.deepEqual(combinedExportHistory.records.map(row=>[row.id,row.from,row.entries]),[[atOpen,'2099-01-01',0]]);
    assert.deepEqual(combinedExportHistory.exporters.map(person=>person.id).sort(),[beforeOpen,atOpen].sort());
    assert.deepEqual((await filterLogExports('2100-01-01',null,atOpen)).records,[]);
    await db.exec('reset role');
    const [emptyLogExportRead,combinedLogExportRead]=(await db.query(`select *,filter_from::text as from_day,filter_through::text as through_day
      from public.academyos_vaccination_download_log_export_reads order by read_at desc,id desc limit 2`)).rows;
    const campExports=(await logReads()).filter(event=>event.action==='csv_export'&&event.camp_id===camp);
    const expectedChoiceSources={
      [beforeOpen]:campExports.find(event=>event.actor_id===north).id,
      [atOpen]:campExports.find(event=>event.actor_id===addRole).id,
    };
    for(const read of [emptyLogExportRead,combinedLogExportRead]){
      assert.deepEqual([read.workspace_id,read.campus_id,read.camp_id,read.actor_id,read.member_id,read.page,read.filter_exporter],
        [school,'north',camp,north,'north',0,atOpen]);
      // Each option points to the row that supplied its display name.
      assert.deepEqual(read.exporter_options,expectedChoiceSources);
    }
    assert.deepEqual([combinedLogExportRead.from_day,combinedLogExportRead.through_day,combinedLogExportRead.export_ids],[dayFilter,dayFilter,[atOpen]]);
    assert.deepEqual([emptyLogExportRead.from_day,emptyLogExportRead.through_day,emptyLogExportRead.export_ids],['2100-01-01',null,[]]);
    await db.exec('rollback');

    const originalReadCount=await auditCount();
    await db.exec(migration('20261201110000_medical_download_log_export_history_csv.sql'));
    assert.equal((await db.query("select count(*)::int as total from public.academyos_vaccination_download_log_export_reads where action='view' and page is not null")).rows[0].total,
      originalReadCount);
    const logExportHistoryCsv=({from=null,through=null,exporter=null,campus='north',id=camp,actor=north,member='north',workspace=school,page=null}={}) =>
      call('medical_camp_download_log_exports',[workspace,1,actor,member,campus,id,page,from,through,exporter,true]);
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      await assert.rejects(logExportHistoryCsv(),{code:'42501'});
    }
    await db.exec('set role service_role');
    for(const scope of [{campus:'south',id:southCamp},{id:southCamp},{actor:director,member:'director'},{workspace:other}]){
      await assert.rejects(logExportHistoryCsv(scope),{code:'42501'});
    }
    await assert.rejects(logExportHistoryCsv({id:healthCamp}),{code:'40001'});
    await assert.rejects(logExportHistoryCsv({page:2}),{code:'22023'});
    await assert.rejects(logExportHistoryCsv({from:'2026-11-02',through:'2026-11-01'}),{code:'22023'});
    const wideStart='2000-01-01',wideEnd='2099-01-01';
    const northPageOne=await filterLogExports(wideStart,wideEnd,oldExport.id);
    const northPageTwo=await filterLogExports(wideStart,wideEnd,oldExport.id,1);
    const exportedHistory=await logExportHistoryCsv({from:wideStart,through:wideEnd,exporter:oldExport.id,actor:addRole,member:'add'});
    assert(northPageOne.hasMore);
    assert(exportedHistory.length>20);
    assert.deepEqual(exportedHistory,[...northPageOne.records,...northPageTwo.records]);
    assert.deepEqual(await logExportHistoryCsv({exporter:southExporter}),[]);
    assert.deepEqual(await logExportHistoryCsv({from:'2100-01-01',exporter:oldExport.id}),[]);
    const afterExport=await filterLogExports(wideStart,wideEnd,oldExport.id);
    assert.deepEqual(afterExport,northPageOne);
    await db.exec('reset role');
    const csvDisclosures=(await db.query(`select id,page,workspace_id,campus_id,camp_id,actor_id,member_id,export_ids,
      filter_from::text as from_day,filter_through::text as through_day,filter_exporter,exporter_options
      from public.academyos_vaccination_download_log_export_reads where action='csv_export' order by read_at desc,id desc`)).rows;
    const [emptyHistoryExport,foreignChoiceExport,fullHistoryExport]=csvDisclosures;
    assert.equal(csvDisclosures.length,3);
    for(const audit of csvDisclosures){
      assert.deepEqual([audit.page,audit.workspace_id,audit.campus_id,audit.camp_id,audit.exporter_options],[null,school,'north',camp,{}]);
    }
    assert.deepEqual([fullHistoryExport.actor_id,fullHistoryExport.member_id,fullHistoryExport.from_day,fullHistoryExport.through_day,
      fullHistoryExport.filter_exporter,fullHistoryExport.export_ids],[addRole,'add',wideStart,wideEnd,oldExport.id,exportedHistory.map(row=>row.id)]);
    assert.deepEqual([foreignChoiceExport.filter_exporter,foreignChoiceExport.export_ids],[southExporter,[]]);
    assert.deepEqual([emptyHistoryExport.from_day,emptyHistoryExport.filter_exporter,emptyHistoryExport.export_ids],['2100-01-01',oldExport.id,[]]);

    await db.exec(migration('20261201120000_medical_log_export_history_csv_downloads.sql'));
    const historyCsvDownloads=(page=0,campus='north',id=camp,actor=north,member='north',workspace=school) =>
      call('medical_camp_log_export_csv_downloads',[workspace,1,actor,member,campus,id,page]);
    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_vaccination_log_export_csv_download_reads'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_vaccination_log_export_csv_download_reads'),{code:'42501'});
      if(role!=='service_role') await assert.rejects(historyCsvDownloads(),{code:'42501'});
    }
    await assert.rejects(historyCsvDownloads(0,'south',southCamp),{code:'42501'});
    await assert.rejects(historyCsvDownloads(0,'north',southCamp),{code:'42501'});
    await assert.rejects(historyCsvDownloads(0,'north',camp,director,'director'),{code:'42501'});
    await assert.rejects(historyCsvDownloads(0,'north',camp,north,'north',other),{code:'42501'});
    await assert.rejects(historyCsvDownloads(0,'north',healthCamp),{code:'40001'});
    await assert.rejects(historyCsvDownloads(10001),{code:'22023'});
    const legacyCsvDownloads=await historyCsvDownloads();
    assert.equal(legacyCsvDownloads.hasMore,false);
    assert.deepEqual(legacyCsvDownloads.records.map(row=>[row.id,row.downloadedBy,row.from,row.through,row.exporter,row.rows]),[
      [emptyHistoryExport.id,'Staff ID north','2100-01-01',null,'Staff ID north',0],
      [foreignChoiceExport.id,'Staff ID north',null,null,'Unavailable exporter',0],
      [fullHistoryExport.id,'Staff ID add',wideStart,wideEnd,'Staff ID north',exportedHistory.length],
    ]);
    assert.deepEqual(await historyCsvDownloads(0,'south',southCamp,south,'south'),{records:[],hasMore:false});
    await db.exec('reset role');

    for(let i=0;i<19;i++) await logExportHistoryCsv({from:'2100-01-01'});
    const namedExportChoice=(await filterLogExports(null,null,null)).exporters.find(person=>person.id===oldExport.id);
    await logExportHistoryCsv({from:wideStart,through:wideEnd,exporter:namedExportChoice.id,actor:addRole,member:'add'});
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,4,name}',to_jsonb('New label'::text)) where id=$1",[school]);
    await db.query("update public.academyos_vaccination_download_log_reads set exporter_name='Updated exporter' where workspace_id=$1 and camp_id=$2 and actor_id=$3",[school,camp,north]);
    await logExportHistoryCsv({campus:'south',id:southCamp,actor:south,member:'south'});
    const sourceCsvDownloads=(await db.query(`select id,read_at from public.academyos_vaccination_download_log_export_reads
      where workspace_id=$1 and campus_id='north' and camp_id=$2 and action='csv_export' order by read_at desc,id desc`,[school,camp])).rows;
    const pageOneCsvDownloads=await historyCsvDownloads(), pageTwoCsvDownloads=await historyCsvDownloads(1);
    assert.deepEqual([pageOneCsvDownloads.records.length,pageOneCsvDownloads.hasMore,pageTwoCsvDownloads.records.length,pageTwoCsvDownloads.hasMore],[20,true,3,false]);
    assert.deepEqual([...pageOneCsvDownloads.records,...pageTwoCsvDownloads.records].map(row=>row.id),sourceCsvDownloads.map(row=>row.id));
    const latestDownload=pageOneCsvDownloads.records[0];
    assert.deepEqual({...latestDownload,downloadedAt:new Date(latestDownload.downloadedAt).toISOString()},{
      id:sourceCsvDownloads[0].id,downloadedBy:'Renamed again (add)',downloadedAt:new Date(sourceCsvDownloads[0].read_at).toISOString(),
      from:wideStart,through:wideEnd,exporter:namedExportChoice.label,rows:exportedHistory.length,
    });
    assert.deepEqual([pageOneCsvDownloads.records[1].exporter,pageOneCsvDownloads.records[1].rows],[null,0]);
    const historyCsvReadAudits=(await db.query(`select workspace_id,campus_id,camp_id,actor_id,member_id,page,download_ids
      from public.academyos_vaccination_log_export_csv_download_reads order by read_at desc,id desc`)).rows;
    assert.deepEqual(historyCsvReadAudits.map(a=>[a.workspace_id,a.campus_id,a.camp_id,a.actor_id,a.member_id,a.page,a.download_ids]),[
      [school,'north',camp,north,'north',1,pageTwoCsvDownloads.records.map(r=>r.id)],
      [school,'north',camp,north,'north',0,pageOneCsvDownloads.records.map(r=>r.id)],
      [school,'south',southCamp,south,'south',0,[]],
      [school,'north',camp,north,'north',0,legacyCsvDownloads.records.map(r=>r.id)],
    ]);
    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{campuses,0,staffIds}','[]') where id=$1",[school]);
    await assert.rejects(historyCsvDownloads(),{code:'42501'});
    await db.exec('rollback');
    await db.exec(migration('20261201130000_medical_log_export_history_csv_download_filters.sql'));
    assert.equal((await db.query('select count(*)::int as total from public.academyos_vaccination_log_export_csv_download_reads where downloader_options is null')).rows[0].total,
      historyCsvReadAudits.length);
    const filterHistoryCsvDownloads=(from,through,downloader,page=0,campus='north',id=camp,actor=north,member='north') =>
      call('medical_camp_log_export_csv_downloads',[school,1,actor,member,campus,id,page,from,through,downloader]);
    const northDownloadOptions=(await historyCsvDownloads()).downloaders;
    assert(northDownloadOptions.some(person=>person.id===foreignChoiceExport.id));
    const scopedFirst=await filterHistoryCsvDownloads(null,null,foreignChoiceExport.id);
    const scopedSecond=await filterHistoryCsvDownloads(null,null,foreignChoiceExport.id,1);
    assert.deepEqual([scopedFirst.hasMore,scopedSecond.hasMore],[true,false]);
    assert.deepEqual([...scopedFirst.records,...scopedSecond.records].map(row=>row.id),
      (await db.query(`select id from public.academyos_vaccination_download_log_export_reads
        where workspace_id=$1 and campus_id='north' and camp_id=$2 and actor_id=$3 and action='csv_export'
        order by read_at desc,id desc`,[school,camp,north])).rows.map(row=>row.id));
    const southDownloader=(await historyCsvDownloads(0,'south',southCamp,south,'south')).downloaders[0].id;
    assert.deepEqual(await filterHistoryCsvDownloads(null,null,southDownloader),
      {records:[],hasMore:false,downloaders:northDownloadOptions});
    await assert.rejects(filterHistoryCsvDownloads(null,null,southDownloader,0,'south',southCamp),{code:'42501'});
    await assert.rejects(filterHistoryCsvDownloads('2024-11-04','2024-11-03',null),{code:'22023'});
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      await assert.rejects(filterHistoryCsvDownloads(null,null,foreignChoiceExport.id),{code:'42501'});
    }
    await db.exec('reset role');

    await db.exec('begin');
    await db.query("update public.academyos_workspaces set configuration=jsonb_set(configuration,'{school,timezone}',to_jsonb('America/New_York'::text)) where id=$1",[school]);
    const [beforeDownloadDay,atDownloadOpen,beforeDownloadClose,atDownloadClose]=[key(601),key(602),key(603),key(604)];
    for(const [id,actor,member,at] of [
      [beforeDownloadDay,north,'north','2024-11-03T03:59:59.999Z'],[atDownloadOpen,addRole,'add','2024-11-03T04:00:00Z'],
      [beforeDownloadClose,north,'north','2024-11-04T04:59:59.999Z'],[atDownloadClose,addRole,'add','2024-11-04T05:00:00Z'],
    ]){
      await db.query(`insert into public.academyos_vaccination_download_log_export_reads
        (id,workspace_id,campus_id,camp_id,actor_id,member_id,action,export_ids,downloader_name,read_at,filter_from)
        values($1,$2,'north',$3,$4,$5,'csv_export','{}','Shared name',$6,'2099-01-01')`,[id,school,camp,actor,member,at]);
    }
    const downloadDay='2024-11-03';
    await db.exec('set local role service_role');
    assert.deepEqual((await filterHistoryCsvDownloads(downloadDay,downloadDay,null)).records.map(row=>row.id),
      [beforeDownloadClose,atDownloadOpen]);
    assert.deepEqual((await filterHistoryCsvDownloads(null,downloadDay,null)).records.map(row=>row.id),
      [beforeDownloadClose,atDownloadOpen,beforeDownloadDay]);
    assert.deepEqual((await filterHistoryCsvDownloads(downloadDay,null,atDownloadOpen)).records.slice(-2).map(row=>row.id),
      [atDownloadClose,atDownloadOpen]);
    const combinedHistoryDownloads=await filterHistoryCsvDownloads(downloadDay,downloadDay,atDownloadOpen);
    assert.deepEqual(combinedHistoryDownloads.records.map(row=>[row.id,row.from,row.rows]),[[atDownloadOpen,'2099-01-01',0]]);
    assert.deepEqual(combinedHistoryDownloads.downloaders.map(person=>person.id).sort(),[beforeDownloadDay,atDownloadOpen].sort());
    const noHistoryDownloads=await filterHistoryCsvDownloads('2100-01-01',null,atDownloadOpen);
    assert.deepEqual(noHistoryDownloads,{records:[],hasMore:false,downloaders:combinedHistoryDownloads.downloaders});
    await db.exec('reset role');
    const [emptyHistoryDownloadRead,combinedHistoryDownloadRead]=(await db.query(`select *,filter_from::text as from_day,filter_through::text as through_day
      from public.academyos_vaccination_log_export_csv_download_reads order by read_at desc,id desc limit 2`)).rows;
    for(const audit of [emptyHistoryDownloadRead,combinedHistoryDownloadRead]){
      assert.deepEqual([audit.workspace_id,audit.campus_id,audit.camp_id,audit.actor_id,audit.member_id,audit.page,audit.filter_downloader],
        [school,'north',camp,north,'north',0,atDownloadOpen]);
      assert.deepEqual(audit.downloader_options,{[beforeDownloadDay]:sourceCsvDownloads[1].id,[atDownloadOpen]:sourceCsvDownloads[0].id});
    }
    assert.deepEqual([combinedHistoryDownloadRead.from_day,combinedHistoryDownloadRead.through_day,combinedHistoryDownloadRead.download_ids],
      [downloadDay,downloadDay,[atDownloadOpen]]);
    assert.deepEqual([emptyHistoryDownloadRead.from_day,emptyHistoryDownloadRead.through_day,emptyHistoryDownloadRead.download_ids],
      ['2100-01-01',null,[]]);
    await db.exec('rollback');

    const downloadReadCount=async ()=>(await db.query('select count(*)::int as total from public.academyos_vaccination_log_export_csv_download_reads')).rows[0].total;
    const previousDownloadReads=await downloadReadCount();
    await db.exec(migration('20261201140000_medical_history_csv_download_log_export.sql'));
    assert.equal((await db.query("select count(*)::int as total from public.academyos_vaccination_log_export_csv_download_reads where action='view' and page is not null")).rows[0].total,
      previousDownloadReads);
    const historyDownloadLogCsv=({from=null,through=null,downloader=null,campus='north',id=camp,actor=north,member='north',workspace=school,page=null}={}) =>
      call('medical_camp_log_export_csv_downloads',[workspace,1,actor,member,campus,id,page,from,through,downloader,true]);
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      await assert.rejects(historyDownloadLogCsv(),{code:'42501'});
    }
    await db.exec('set role service_role');
    for(const scope of [{campus:'south',id:southCamp},{id:southCamp},{actor:director,member:'director'},{workspace:other}]){
      await assert.rejects(historyDownloadLogCsv(scope),{code:'42501'});
    }
    await assert.rejects(historyDownloadLogCsv({id:healthCamp}),{code:'40001'});
    await assert.rejects(historyDownloadLogCsv({page:2}),{code:'22023'});
    await assert.rejects(historyDownloadLogCsv({from:'2026-11-02',through:'2026-11-01'}),{code:'22023'});
    const fullDownloadFilters={from:wideStart,through:wideEnd,downloader:foreignChoiceExport.id};
    const filteredCsvDownloadLog=await historyDownloadLogCsv({...fullDownloadFilters,actor:addRole,member:'add'});
    assert(filteredCsvDownloadLog.length>20);
    assert.deepEqual(filteredCsvDownloadLog,[...scopedFirst.records,...scopedSecond.records]);
    assert.deepEqual(await historyDownloadLogCsv({downloader:southDownloader}),[]);
    assert.deepEqual(await historyDownloadLogCsv({from:'2100-01-01',downloader:foreignChoiceExport.id}),[]);
    assert.deepEqual(await filterHistoryCsvDownloads(null,null,foreignChoiceExport.id),scopedFirst);
    await db.exec('reset role');
    const csvDownloadLogAudits=(await db.query(`select page,workspace_id,campus_id,camp_id,actor_id,member_id,download_ids,
      filter_from::text as from_day,filter_through::text as through_day,filter_downloader,downloader_options
      from public.academyos_vaccination_log_export_csv_download_reads where action='csv_export' order by read_at desc,id desc`)).rows;
    assert.equal(csvDownloadLogAudits.length,3);
    for(const audit of csvDownloadLogAudits){
      assert.deepEqual([audit.page,audit.workspace_id,audit.campus_id,audit.camp_id,audit.downloader_options],[null,school,'north',camp,{}]);
    }
    const emptyDownloadLogExport=csvDownloadLogAudits.find(audit=>audit.from_day==='2100-01-01');
    const foreignDownloadLogExport=csvDownloadLogAudits.find(audit=>audit.filter_downloader===southDownloader);
    const fullDownloadLogExport=csvDownloadLogAudits.find(audit=>audit.actor_id===addRole);
    assert.deepEqual([fullDownloadLogExport.actor_id,fullDownloadLogExport.member_id,fullDownloadLogExport.from_day,
      fullDownloadLogExport.through_day,fullDownloadLogExport.filter_downloader,fullDownloadLogExport.download_ids],
      [addRole,'add',wideStart,wideEnd,foreignChoiceExport.id,filteredCsvDownloadLog.map(row=>row.id)]);
    assert.deepEqual([foreignDownloadLogExport.filter_downloader,foreignDownloadLogExport.download_ids],[southDownloader,[]]);
    assert.deepEqual([emptyDownloadLogExport.from_day,emptyDownloadLogExport.filter_downloader,emptyDownloadLogExport.download_ids],
      ['2100-01-01',foreignChoiceExport.id,[]]);

    await db.exec('alter table public.academyos_vaccination_log_export_csv_download_reads add constraint simulated_history_csv_read_failure check(false) not valid');
    await assert.rejects(historyDownloadLogCsv(),{code:'23514'});
    await assert.rejects(historyDownloadLogCsv({from:'2100-01-01'}),{code:'23514'});
    console.log('PASS history CSV download log export, all pages, scope, zero matches and mandatory export audit.');
    await assert.rejects(filterHistoryCsvDownloads(null,null,foreignChoiceExport.id),{code:'23514'});
    await assert.rejects(filterHistoryCsvDownloads('2100-01-01',null,foreignChoiceExport.id),{code:'23514'});
    console.log('PASS history CSV download filters, DST, scoped people, pagination, legacy audit and fail-closed disclosure.');
    await assert.rejects(historyCsvDownloads(),{code:'23514'});
    await assert.rejects(historyCsvDownloads(2),{code:'23514'});
    console.log('PASS history CSV download metadata and snapshots, campus scope, pagination, exact read audit and audit failure.');

    await db.exec('alter table public.academyos_vaccination_download_log_export_reads add constraint simulated_export_history_read_failure check(false) not valid');
    await assert.rejects(logExportHistoryCsv(),{code:'23514'});
    await assert.rejects(logExportHistoryCsv({from:'2100-01-01'}),{code:'23514'});
    console.log('PASS filtered export history CSV, all pages, assigned campuses, empty files and mandatory export audit.');
    await assert.rejects(filterLogExports('2100-01-01',null,null),{code:'23514'});
    await assert.rejects(filterLogExports(null,null,oldExport.id),{code:'23514'});
    console.log('PASS export date and exporter filters, camp scope, DST, paged disclosures, historical compatibility and complete audit.');
    await assert.rejects(logExportHistory(),{code:'23514'});
    await assert.rejects(logExportHistory(0,'south',southCamp,south,'south'),{code:'23514'});
    console.log('PASS log export history, saved filters, historical actor labels, pager, campus privileges and audit enforcement.');

    await db.exec('alter table public.academyos_vaccination_download_log_reads add constraint simulated_download_log_failure check(false) not valid');
    await assert.rejects(downloadLog(),{code:'23514'});
    await assert.rejects(downloadLog(0,'south',southCamp,south,'south'),{code:'23514'});
    await assert.rejects(filteredLog('2099-01-01',null,legacy.id),{code:'23514'});
    await assert.rejects(downloadLogCsv(),{code:'23514'});
    await assert.rejects(downloadLogCsv({from:'2099-01-01'}),{code:'23514'});
    console.log('PASS download log CSV across all pages, campus and role scope, original filters, empty exports and mandatory audit.');
    console.log('PASS filtered CSV downloads, local day and DST boundaries, distinct people, scoped options, pagination and audit.');
    console.log('PASS download log scope, historical names and filters, zero counts, pagination and fail-closed read auditing.');
    await db.exec('alter table public.academyos_vaccination_export_history_reads add constraint simulated_read_failure check(false) not valid');
    await assert.rejects(historyCsv(),{code:'23514'});
    await assert.rejects(historyCsv({from:'2100-01-01'}),{code:'23514'});
    await assert.rejects(history(),{code:'23514'});
    await assert.rejects(filteredHistory('2100-01-01',null,allEvents[1].id),{code:'23514'});
    await assert.rejects(history(0,'south',southCamp,south,'south'),{code:'23514'});
    const purposes=(await db.query('select distinct purpose from public.academyos_vaccination_consent_audit')).rows.map(r=>r.purpose).sort();
    assert.deepEqual(purposes,['guardian_decision','guardian_read','staff_read','vaccination_record']);
    await db.exec("alter table public.academyos_vaccination_consent_audit add constraint simulated_failure check(false) not valid");
    await assert.rejects(list(),{code:'23514'});
    await assert.rejects(staff(),{code:'23514'});
    await assert.rejects(register(),{code:'23514'});
    await assert.rejects(exportCsv(),{code:'23514'});
    assert.equal((await events()).rows.length,3);
    await db.exec('alter table public.academyos_vaccination_consent_audit drop constraint simulated_failure');
    await db.exec('alter table public.academyos_vaccination_consent_exports add constraint simulated_export_failure check(false) not valid');
    await assert.rejects(exportCsv(),{code:'23514'});
    console.log('PASS full filtered history CSV, campus scope, exact export audit and fail-closed empty downloads.');
    console.log('PASS export filters, school-local date bounds, same-name exporters, pagination and audit of disclosed choices.');
    console.log('PASS export history scope, historical identities and student counts, pagination, empty reads and audit failure.');
    console.log('PASS guardian and campus scope, consent conflicts, schedule changes, vaccination enforcement, notifications, audit and privileges.');
  } finally {await db.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
