// Run from desktop with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const migrations = 'supabase/migrations/';
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const school = uuid(1), otherSchool = uuid(2), owner = uuid(3);
const members = [
  {id:'north-tech',name:'North technician',role:'School IT',actor:uuid(4)},
  {id:'south-tech',name:'South technician',role:'School IT',actor:uuid(5)},
  {id:'teacher',name:'Teacher',role:'Teacher',actor:uuid(6)},
  {id:'both-tech',name:'IT and library',role:'Library',actor:uuid(7)},
  {id:'owner',name:'School Admin',role:'School IT',actor:owner},
  {id:'unassigned',name:'Unassigned technician',role:'School IT',actor:uuid(8)},
  {id:'teacher-two',name:'Another teacher',role:'Teacher',actor:uuid(9)},
  {id:'science-tech',name:'Science lab assistant',role:'Science Labs',actor:uuid(10)},
].map(member=>({...member,status:'Active',email:member.id+'@example.test'}));
const configuration = {
  members:members.map(({actor,...member})=>member),
  campuses:[
    {id:'north',name:'North campus',staffIds:['north-tech','teacher','both-tech','owner','science-tech']},
    {id:'south',name:'South campus',staffIds:['south-tech'],inChargeId:'both-tech'},
  ],
  classes:[
    {id:'class-north',grade:'9',section:'A',campusId:'north',classTeacherId:'teacher',subjectTeachers:[{memberId:'teacher-two'}]},
    {id:'class-south',grade:'9',section:'B',campusId:'south',subjectTeachers:[{memberId:'teacher'}]},
    {id:'class-third',grade:'10',section:'A',campusId:'north',classTeacherId:'teacher-two'},
    {id:'class-fourth',grade:'10',section:'B',campusId:'north',classTeacherId:'teacher'},
  ],
  roleAssignments:[{memberId:'both-tech',userId:uuid(7),roles:['School IT']}],
};
const ticket = {title:'Library Wi-Fi',description:'Access point offline',priority:'urgent',status:'open'};
const device = {
  assetTag:'AP-01',name:'Library access point',deviceType:'Network equipment',serialNumber:'AP-001',
  location:'Library',warrantyUntil:'2027-06-01',status:'in_service',
};
const deny = (promise,code='42501') => assert.rejects(promise,error=>error.code===code);

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);
      grant select,update on public.academyos_workspaces,public.academyos_invitations to service_role;
    `);
    const approvals = fs.readFileSync(migrations+'20261126021900_shared_approvals.sql','utf8');
    const campusHelper = approvals.match(/create function public\.academyos_approval_campuses\([\s\S]*?\$\$;/)[0];
    await db.exec(campusHelper);
    const facilities = fs.readFileSync(migrations+'20261128174000_facilities_work_orders.sql','utf8');
    await db.exec(facilities.match(/create function public\.academyos_facilities_campuses\([\s\S]*?\$\$;/)[0]);
    await db.exec(fs.readFileSync(migrations+'20261202000000_it_helpdesk_device_register.sql','utf8'));
    await db.exec(fs.readFileSync(migrations+'20261202010000_it_software_licences.sql','utf8'));
    await db.exec(fs.readFileSync(migrations+'20261202020000_it_password_reset_requests.sql','utf8'));
    await db.exec(fs.readFileSync(migrations+'20261202030000_it_network_backup_status.sql','utf8'));
    await db.exec(fs.readFileSync(migrations+'20261126043000_science_labs.sql','utf8'));
    await db.exec(fs.readFileSync(migrations+'20261126053000_lab_practical_templates.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,owner,configuration]);
    for (const member of members) {
      await db.query('insert into auth.users values($1)',[member.actor]);
    }
    for (const member of members.filter(member=>member.id!=='owner')) {
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,otherSchool,member.actor,member.id,member.email]);
    }
    // Seed a pre-existing science room before the new room-kind column is added.
    const scienceRoom=uuid(79);
    await db.query("insert into public.academyos_lab_rooms(id,workspace_id,campus_id,name) values($1,$2,'north','Science lab')",[scienceRoom,school]);
    await db.exec(fs.readFileSync(migrations+'20261202040000_it_computer_lab_bookings.sql','utf8'));
    await db.exec('set role service_role');

    async function rpc(name,member,args,{workspace=school,actor=members.find(person=>person.id===member)?.actor,revision=1}={}) {
      const params = [workspace,revision,actor,member,...args];
      const {rows} = await db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params);
      return rows[0].result;
    }
    const read = (member,{campus=null,view='tickets',status=view==='tickets'?'active':'all',query='',page=0,...context}={}) =>
      rpc('read_it_dashboard',member,[campus,view,status,query,page],context);
    const save = (kind,member,id,campus,expected,values,context) =>
      rpc('save_it_'+kind,member,[id,campus,expected,values],context);
    const northTicket = uuid(20), southTicket = uuid(21), northDevice = uuid(22), southDevice = uuid(23);
    await save('ticket','north-tech',northTicket,'north',null,{...ticket,assigneeId:'both-tech'});
    await save('ticket','north-tech',northTicket,'north',null,{...ticket,assigneeId:'both-tech'});
    await save('ticket','south-tech',southTicket,'south',null,{...ticket,title:'South projector'});
    await save('device','north-tech',northDevice,'north',null,device);
    await save('device','south-tech',southDevice,'south',null,{...device,status:'out_of_service'});
    await save('ticket','north-tech',uuid(24),'north',null,{...ticket,title:'Other school ticket'},{workspace:otherSchool});

    const north = await read('north-tech');
    assert.deepEqual(north.campuses.map(item=>item.id),['north']);
    assert.deepEqual(north.campuses[0].technicians.map(item=>item.id),['both-tech','north-tech']);
    assert.deepEqual(north.records.map(item=>item.id),[northTicket]);
    assert.equal(north.records[0].assigneeName,'IT and library');
    assert.deepEqual(north.counts,{openTickets:1,urgentTickets:1,inService:1,needsRepair:0,outOfService:0,retired:0});
    assert.equal((await read('both-tech')).counts.openTickets,2);
    assert.deepEqual((await read('both-tech',{campus:'south',view:'devices',status:'out_of_service'})).records.map(item=>item.id),[southDevice]);
    assert.deepEqual((await read('north-tech',{view:'devices',query:'ap-001'})).records.map(item=>item.id),[northDevice]);
    assert.deepEqual((await read('unassigned')).campuses,[]);
    assert.equal((await read('unassigned')).counts.openTickets,0);
    assert.deepEqual((await read('north-tech',{workspace:otherSchool})).records.map(item=>item.title),['Other school ticket']);

    await deny(read('north-tech',{campus:'south'}));
    await deny(read('teacher'));
    await deny(read('owner'));
    await deny(read('north-tech',{actor:uuid(5)}));
    await deny(read('north-tech',{revision:0}),'40001');
    await deny(save('ticket','north-tech',uuid(25),'south',null,ticket));
    await deny(save('ticket','north-tech',southTicket,'north',1,ticket));
    await deny(save('device','north-tech',southDevice,'north',1,device));
    await deny(save('ticket','north-tech',northTicket,null,1,{...ticket,assigneeId:'south-tech'}),'22023');
    await deny(save('ticket','north-tech',northTicket,null,1,{...ticket,assigneeId:'teacher'}),'22023');
    await deny(save('ticket','north-tech',northTicket,null,1,{...ticket,status:'resolved'}),'23514');
    await deny(save('device','north-tech',uuid(25),'north',null,{...device,assetTag:'ap-01'}),'23505');

    const resolved = {...ticket,assigneeId:'both-tech',status:'resolved',resolution:'Replaced the access point.'};
    await save('ticket','north-tech',northTicket,null,1,resolved);
    await save('ticket','north-tech',northTicket,null,1,resolved);
    assert.equal((await read('north-tech')).counts.openTickets,0);
    assert.equal((await read('north-tech',{status:'resolved'})).records[0].resolution,resolved.resolution);
    await deny(save('ticket','north-tech',northTicket,null,1,{...ticket,status:'in_progress'}),'40001');
    await save('device','north-tech',northDevice,null,1,{...device,status:'needs_repair'});
    const repair = await read('north-tech',{view:'devices',status:'needs_repair'});
    assert.equal(repair.counts.needsRepair,1);
    assert.equal(repair.records[0].warrantyUntil,device.warrantyUntil);

    const today='2027-01-10';
    const readLicences=(member,{campus=null,filter='active',page=0,...context}={})=>
      rpc('read_it_software_licences',member,[campus,today,filter,page],context);
    const saveLicence=(member,id,campus,expected,values,context)=>
      rpc('save_it_software_licence',member,[id,campus,expected,values],context);
    const licence={software:'Classroom design suite',vendor:'Example software',seats:20,expiresOn:'2027-02-09'};
    const [within30,within31,expiresToday,expired,southLicence,otherLicence]=[40,41,42,43,44,45].map(uuid);
    await saveLicence('north-tech',within30,'north',null,licence);
    await saveLicence('north-tech',within30,'north',null,licence);
    await saveLicence('north-tech',within31,'north',null,{...licence,expiresOn:'2027-02-10'});
    await saveLicence('north-tech',expiresToday,'north',null,{...licence,expiresOn:today});
    await saveLicence('north-tech',expired,'north',null,{...licence,expiresOn:'2027-01-09'});
    await saveLicence('south-tech',southLicence,'south',null,licence);
    await saveLicence('north-tech',otherLicence,'north',null,licence,{workspace:otherSchool});
    const notice=await readLicences('north-tech',{filter:'summary'});
    assert.deepEqual(notice,{expiring:2,expired:1,records:[],hasMore:false});
    const attention=await readLicences('north-tech',{filter:'attention'});
    assert.deepEqual(attention.records.map(({id,daysLeft})=>[id,daysLeft]),[[expired,-1],[expiresToday,0],[within30,30]]);
    assert.equal(attention.records.find(record=>record.id===within30).revision,1);
    assert.equal((await readLicences('both-tech')).expiring,3);
    assert.deepEqual((await readLicences('both-tech',{campus:'south'})).records.map(record=>record.id),[southLicence]);
    assert.deepEqual((await readLicences('north-tech',{workspace:otherSchool})).records.map(record=>record.id),[otherLicence]);
    assert.deepEqual((await readLicences('unassigned')).records,[]);
    assert.equal((await readLicences('unassigned')).expiring,0);
    await deny(readLicences('north-tech',{campus:'south'}));
    await deny(readLicences('teacher'));
    await deny(readLicences('owner'));
    await deny(readLicences('north-tech',{actor:uuid(5)}));
    await deny(saveLicence('north-tech',uuid(46),'south',null,licence));
    await deny(saveLicence('north-tech',southLicence,'north',1,licence));
    await deny(saveLicence('north-tech',otherLicence,'north',1,licence));
    await deny(saveLicence('north-tech',within30,'north',null,{...licence,software:'Conflicting retry'}),'23505');
    await saveLicence('north-tech',within30,null,1,{...licence,expiresOn:'2028-02-09'});
    await deny(saveLicence('north-tech',within30,null,1,{...licence,seats:15}),'40001');
    await saveLicence('north-tech',expired,null,1,{...licence,expiresOn:'2027-01-09',archived:true});
    assert.deepEqual((await readLicences('north-tech',{filter:'archived'})).records.map(record=>record.id),[expired]);
    assert.deepEqual(await readLicences('north-tech',{filter:'summary'}),{expiring:1,expired:0,records:[],hasMore:false});
    await saveLicence('north-tech',expired,null,2,{...licence,expiresOn:'2027-01-09',archived:false});
    assert.equal((await readLicences('north-tech',{filter:'summary'})).expired,1);

    const resetList=(member,{view='mine',campus=null,filter='open',...context}={})=>
      rpc('read_it_password_reset_requests',member,[view,campus,filter,0],context);
    const requestReset=(member,id,campus,reason='forgot_password',context)=>
      rpc('submit_it_password_reset_request',member,[id,campus,reason],context);
    const reviewReset=(member,id,action='review',outcome=null,context)=>
      rpc('review_it_password_reset_request',member,[id,action,outcome],context);
    const [teacherReset,southReset,otherReset,teacherNext]=[51,52,53,54].map(uuid);
    assert.deepEqual((await resetList('teacher')).campuses.map(campus=>campus.id),['north','south']);
    await requestReset('teacher',teacherReset,'north');
    await requestReset('teacher',teacherReset,'north');
    await requestReset('south-tech',southReset,'south','reset_email_missing');
    await requestReset('teacher',otherReset,'south','other',{workspace:otherSchool});
    await deny(requestReset('teacher',teacherNext,'south'),'23505');
    await deny(requestReset('teacher',teacherNext,'elsewhere'));
    await deny(requestReset('unassigned',teacherNext,'north'));
    await deny(requestReset('teacher',teacherNext,'north','other',{actor:uuid(5)}));
    await deny(resetList('owner'));
    const mine=await resetList('teacher');
    assert.equal(mine.pending,1);
    assert.deepEqual(mine.records.map(record=>record.id),[teacherReset]);
    assert.equal(Object.hasOwn(mine.records[0],'requesterEmail'),false);
    assert.deepEqual((await resetList('teacher',{workspace:otherSchool})).records.map(record=>record.id),[otherReset]);

    const queue=await resetList('north-tech',{view:'queue'});
    assert.equal(queue.pending,1);
    assert.deepEqual(queue.records.map(record=>[record.id,record.requesterEmail]),[[teacherReset,'teacher@example.test']]);
    assert.deepEqual((await resetList('both-tech',{view:'queue',campus:'south'})).records.map(record=>record.id),[southReset]);
    assert.equal((await resetList('unassigned',{view:'queue'})).pending,0);
    await deny(resetList('teacher',{view:'queue'}));
    await deny(resetList('north-tech',{view:'queue',campus:'south'}));
    await deny(reviewReset('north-tech',southReset));
    await deny(reviewReset('north-tech',otherReset));
    await deny(reviewReset('teacher',teacherReset));
    await deny(reviewReset('north-tech',teacherReset,'resolve','instructions_provided'),'40001');
    await reviewReset('north-tech',teacherReset);
    await reviewReset('north-tech',teacherReset);
    assert((await resetList('teacher')).records[0].reviewedAt);
    await deny(reviewReset('both-tech',teacherReset),'40001');
    await deny(reviewReset('north-tech',teacherReset,'resolve','password_value'),'22023');
    await reviewReset('both-tech',teacherReset,'resolve','instructions_provided');
    await reviewReset('both-tech',teacherReset,'resolve','instructions_provided');
    assert.equal((await resetList('teacher')).records[0].outcome,'instructions_provided');
    assert.equal((await resetList('north-tech',{view:'queue'})).pending,0);
    assert.equal((await resetList('north-tech',{view:'queue',filter:'resolved'})).records[0].id,teacherReset);
    const {rows:[audit]}=await db.query('select reviewed_by,resolved_by from public.academyos_it_password_reset_requests where id=$1',[teacherReset]);
    assert.deepEqual(audit,{reviewed_by:uuid(4),resolved_by:uuid(7)});
    await requestReset('teacher',teacherNext,'north');

    const infrastructure = (member,{campus=null,view='backups',filter='open',job=null,page=0,...context}={}) =>
      rpc('read_it_network_backups',member,[campus,view,filter,job,page],context);
    const writeStatus = (member,action,id,campus,values,context) =>
      rpc('write_it_network_backups',member,[action,id,campus,values],context);
    const northOutage=uuid(60),southOutage=uuid(61),northJob=uuid(62),southJob=uuid(63),neverRun=uuid(64);
    const outage={service:'Wi-Fi',summary:'Access point offline'};
    const jobSpec={name:'Nightly school backup',intervalHours:24};
    const {rows:[{now}]}=await db.query('select now()');
    const hoursAgo=hours=>new Date(new Date(now).getTime()-hours*3600000).toISOString();
    await writeStatus('north-tech','report',northOutage,'north',{...outage,actualAt:hoursAgo(2)});
    await writeStatus('north-tech','report',northOutage,'north',{...outage,actualAt:hoursAgo(2)});
    await writeStatus('south-tech','report',southOutage,'south',outage);
    await deny(writeStatus('north-tech','report',uuid(65),'north',{...outage,actualAt:hoursAgo(-1)}),'22023');
    await deny(writeStatus('north-tech','restore',southOutage,null,{resolution:'Replaced the access point.'}));
    await deny(writeStatus('north-tech','report',uuid(65),'south',outage));
    await deny(writeStatus('north-tech','report',northOutage,'north',{...outage,service:'Firewall'}),'23505');
    assert.deepEqual((await infrastructure('north-tech',{view:'outages'})).records.map(row=>row.id),[northOutage]);
    assert.equal((await infrastructure('both-tech',{view:'outages'})).counts.openOutages,2);
    await writeStatus('north-tech','restore',northOutage,null,{resolution:'Replaced the access point.'});
    await writeStatus('north-tech','restore',northOutage,null,{resolution:'Replaced the access point.'});
    assert.equal((await infrastructure('north-tech')).counts.openOutages,0);
    assert.equal((await infrastructure('north-tech',{view:'outages',filter:'restored'})).records[0].resolution,'Replaced the access point.');

    await writeStatus('north-tech','add_job',northJob,'north',jobSpec);
    await writeStatus('north-tech','add_job',northJob,'north',jobSpec);
    await writeStatus('south-tech','add_job',southJob,'south',jobSpec);
    await writeStatus('north-tech','add_job',neverRun,'north',{...jobSpec,name:'First backup pending'});
    const newJobs=await infrastructure('north-tech');
    assert.deepEqual(newJobs.counts,{openOutages:0,failedBackups:0,overdueBackups:0});
    assert.equal(newJobs.records.find(row=>row.id===neverRun).lastSuccessAt,null);
    await db.exec('reset role');
    await db.query("update public.academyos_it_backup_jobs set created_at=now()-interval '25 hours' where id=$1",[neverRun]);
    await db.exec('set role service_role');

    const recordRun=(id,outcome,hours,jobId=northJob,member='north-tech') =>
      writeStatus(member,'record_run',uuid(id),null,{jobId,outcome,actualAt:hoursAgo(hours)});
    await recordRun(66,'failed',2);
    await recordRun(67,'succeeded',30);
    await recordRun(67,'succeeded',30);
    const overdue=await infrastructure('north-tech');
    assert.deepEqual(overdue.counts,{openOutages:0,failedBackups:1,overdueBackups:2});
    assert.equal(overdue.records.find(row=>row.id===neverRun).lastOutcome,null);
    const failed=overdue.records.find(row=>row.id===northJob);
    assert.equal(failed.lastOutcome,'failed');
    assert.equal(failed.overdue,true);
    assert.equal(Date.parse(failed.lastSuccessAt),Date.parse(hoursAgo(30)));
    assert.equal(Date.parse(failed.nextDueAt),Date.parse(hoursAgo(6)));
    assert.deepEqual((await infrastructure('north-tech',{view:'runs',job:northJob})).records.map(row=>row.outcome),['failed','succeeded']);
    await deny(recordRun(69,'succeeded',-1),'22023');
    await deny(recordRun(69,'failed',1,southJob));
    await deny(infrastructure('north-tech',{view:'runs',job:southJob}));
    await deny(infrastructure('north-tech',{campus:'south'}));
    await deny(infrastructure('north-tech',{view:'runs',job:northJob,workspace:otherSchool}));
    await deny(infrastructure('teacher'));
    await deny(infrastructure('owner'));
    assert.deepEqual((await infrastructure('unassigned')).records,[]);
    assert.deepEqual((await infrastructure('both-tech',{campus:'south'})).records.map(row=>row.id),[southJob]);

    await recordRun(68,'succeeded',1);
    assert.deepEqual((await infrastructure('north-tech')).counts,{openOutages:0,failedBackups:0,overdueBackups:1});
    const changed={...jobSpec,intervalHours:1,expectedRevision:1};
    await writeStatus('north-tech','edit_job',northJob,null,changed);
    await writeStatus('north-tech','edit_job',northJob,null,changed);
    await deny(writeStatus('north-tech','edit_job',northJob,null,{...changed,intervalHours:2}),'40001');
    const updated=(await infrastructure('north-tech')).records.find(row=>row.id===northJob);
    assert.equal(updated.intervalHours,1);
    assert.equal(updated.overdue,true);

    const labToday='2026-11-29',tomorrow='2026-11-30';
    const northLab=uuid(80),northLabTwo=uuid(81),southLab=uuid(82);
    const booking=uuid(83),conflictingRoom=uuid(84),conflictingClass=uuid(85),conflictingTeacher=uuid(86),nextBooking=uuid(87);
    const scienceRead=async (teacher=false)=>{
      const {rows:[row]}=await db.query(
        "select public.academyos_read_labs_with_practicals($1,array['north'],'bookings',$2,0,$3,null,'',null) as result",
        [school,labToday,teacher?uuid(6):null]
      );
      return row.result;
    };
    const labs=(member,{teacher=false,campus=null,view='bookings',date=labToday,page=0,...context}={})=>
      rpc('read_computer_labs',member,[teacher,campus,view,labToday,date,page],context);
    const labWrite=(member,teacher,action,id,values,context)=>
      rpc('write_computer_labs',member,[teacher,action,id,labToday,values],context);
    const scienceWrite=(member,action,id,values)=>
      rpc('write_labs_with_practicals',member,[action,id,labToday,values]);
    const northSlot={roomId:northLab,classId:'class-north',title:'Spreadsheets',date:labToday,startsAt:'09:00',endsAt:'10:00'};
    const addLab=(member,id,campusId,name)=>labWrite(member,false,'add_room',id,{campusId,name});
    await addLab('north-tech',northLab,'north','Computer lab 1');
    await addLab('north-tech',northLab,'north','Computer lab 1');
    await addLab('north-tech',northLabTwo,'north','Computer lab 2');
    await addLab('south-tech',southLab,'south','South computer lab');
    await deny(addLab('north-tech',uuid(89),'south','Outside campus'),'22023');
    await deny(labs('north-tech',{campus:'south'}));
    await deny(labs('science-tech'));
    await deny(labs('north-tech',{teacher:true}));
    await deny(labs('teacher',{teacher:true,view:'pending'}),'22023');
    await deny(labWrite('teacher',true,'approve_booking',booking,{}));
    await deny(labWrite('north-tech',false,'request_booking',booking,northSlot));
    await deny(labWrite('teacher',true,'request_booking',booking,{...northSlot,roomId:southLab}),'22023');
    await deny(labWrite('teacher-two',true,'request_booking',booking,{...northSlot,classId:'class-fourth'}),'22023');
    await deny(labWrite('teacher',true,'request_booking',booking,{...northSlot,roomId:scienceRoom}),'22023');
    await deny(scienceWrite('teacher','request_booking',booking,{...northSlot,labKind:'computer'}),'22023');

    await labWrite('teacher',true,'request_booking',booking,northSlot);
    await labWrite('teacher',true,'request_booking',booking,northSlot);
    await labWrite('teacher-two',true,'request_booking',conflictingRoom,{...northSlot,classId:'class-third',title:'Typing'});
    await labWrite('teacher-two',true,'request_booking',conflictingClass,{...northSlot,roomId:northLabTwo});
    await labWrite('teacher',true,'request_booking',conflictingTeacher,{...northSlot,roomId:northLabTwo,classId:'class-fourth'});
    await labWrite('teacher',true,'request_booking',nextBooking,{...northSlot,date:tomorrow});
    assert.deepEqual((await labs('teacher',{teacher:true})).bookings.map(row=>row.id),[booking,conflictingTeacher]);
    assert.deepEqual((await labs('north-tech')).computerSummary,{todayBookings:0,pending:5});
    assert.deepEqual((await labs('north-tech',{view:'pending'})).bookings.map(row=>row.id),
      [booking,conflictingRoom,conflictingClass,conflictingTeacher,nextBooking]);
    assert.equal((await labs('north-tech',{view:'pending',page:1})).bookings.length,0);
    assert.deepEqual((await labs('south-tech',{view:'pending'})).bookings,[]);
    assert.deepEqual((await labs('both-tech',{campus:'south'})).rooms.map(row=>row.id),[southLab]);
    assert.deepEqual((await labs('north-tech',{workspace:otherSchool})).rooms,[]);
    await deny(labWrite('south-tech',false,'approve_booking',booking,{}),'22023');
    await deny(labWrite('south-tech',false,'decline_booking',booking,{reason:'Outside campus'}),'22023');
    await deny(scienceWrite('science-tech','approve_booking',booking,{}),'22023');
    await deny(scienceWrite('science-tech','save_practical',uuid(90),{roomId:northLab,title:'Computer practice',equipment:[],practicalRevision:0}),'22023');
    await deny(labWrite('teacher-two',true,'cancel_booking',booking,{}),'22023');

    await labWrite('north-tech',false,'approve_booking',booking,{});
    await labWrite('north-tech',false,'approve_booking',booking,{});
    for (const conflict of [conflictingRoom,conflictingClass,conflictingTeacher]) {
      await deny(labWrite('north-tech',false,'approve_booking',conflict,{}),'40001');
    }
    assert.deepEqual((await labs('north-tech')).computerSummary,{todayBookings:1,pending:4});
    await labWrite('north-tech',false,'decline_booking',conflictingRoom,{reason:'Room is booked'});
    assert.equal((await labs('teacher-two',{teacher:true})).bookings[0].declineReason,'Room is booked');
    const adjacent=uuid(88);
    await labWrite('teacher-two',true,'request_booking',adjacent,{...northSlot,classId:'class-third',startsAt:'10:00',endsAt:'11:00'});
    await labWrite('north-tech',false,'approve_booking',adjacent,{});
    assert.deepEqual((await labs('north-tech')).computerSummary,{todayBookings:2,pending:3});
    await deny(scienceWrite('teacher','request_booking',uuid(91),{...northSlot,roomId:scienceRoom}),'40001');
    await scienceWrite('teacher','request_booking',uuid(91),{...northSlot,roomId:scienceRoom,startsAt:'10:00',endsAt:'11:00'});
    await scienceWrite('science-tech','approve_booking',uuid(91),{});
    assert.deepEqual((await scienceRead()).rooms.map(row=>row.id),[scienceRoom]);
    assert.deepEqual((await scienceRead(true)).bookings.map(row=>row.id),[uuid(91)]);
    assert.deepEqual((await labs('north-tech')).rooms.map(row=>row.id),[northLab,northLabTwo]);
    await labWrite('teacher',true,'cancel_booking',booking,{});
    await labWrite('north-tech',false,'approve_booking',conflictingClass,{});
    assert.deepEqual((await labs('north-tech')).computerSummary,{todayBookings:2,pending:2});
    assert.equal((await labs('teacher',{teacher:true})).bookings[0].status,'cancelled');

    await db.exec('set role authenticated');
    await deny(labs('teacher',{teacher:true}));
    await deny(labWrite('north-tech',false,'approve_booking',nextBooking,{}));
    await deny(db.query('select * from public.academyos_lab_bookings'));
    for (const table of ['network_outages','backup_jobs','backup_runs']) {
      await deny(db.query('select * from public.academyos_it_'+table));
    }
    await deny(infrastructure('north-tech'));
    await deny(writeStatus('north-tech','restore',northOutage,null,{resolution:'Client write'}));
    await deny(db.query('select * from public.academyos_it_password_reset_requests'));
    await deny(resetList('teacher'));
    await deny(requestReset('teacher',uuid(55),'north'));
    await deny(reviewReset('north-tech',teacherNext));
    await deny(db.query('select * from public.academyos_it_software_licences'));
    await deny(readLicences('north-tech'));
    await deny(saveLicence('north-tech',uuid(46),'north',null,licence));
    await deny(db.query('select * from public.academyos_it_tickets'));
    await deny(db.query('insert into public.academyos_it_devices(id) values ($1)',[uuid(30)]));
    await deny(read('north-tech'));
    await db.exec('set role service_role');
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and member_id='north-tech'",[school]);
    await deny(read('north-tech'));
    await deny(readLicences('north-tech'));
    await deny(resetList('north-tech',{view:'queue'}));
    await deny(infrastructure('north-tech'));
    await deny(writeStatus('north-tech','add_job',uuid(70),'north',jobSpec));
    await deny(labs('north-tech'));
    await deny(labWrite('north-tech',false,'approve_booking',nextBooking,{}));
    const revised = structuredClone(configuration);
    revised.campuses[0].staffIds = revised.campuses[0].staffIds.filter(id=>id!=='both-tech');
    revised.roleAssignments.push({memberId:'owner',userId:owner,roles:['School IT']});
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,revised]);
    await deny(read('both-tech'),'40001');
    assert.deepEqual((await read('both-tech',{revision:2})).campuses.map(item=>item.id),['south']);
    assert.equal((await read('owner',{revision:2})).counts.needsRepair,1);
    assert.deepEqual((await readLicences('both-tech',{revision:2})).records.map(record=>record.id),[southLicence]);
    assert.deepEqual((await resetList('both-tech',{view:'queue',revision:2})).records.map(record=>record.id),[southReset]);
    await deny(reviewReset('both-tech',teacherNext,'review',null,{revision:2}));
    await deny(infrastructure('both-tech',{revision:2,view:'runs',job:northJob}));
    console.log('PASS: campus-scoped IT records, licence expiry, password resets, outage lifecycle, backup health and history, scoped computer-lab bookings, conflicts with science labs, revocation, and client grants.');
  } finally {await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
