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
].map(member=>({...member,status:'Active',email:member.id+'@example.test'}));
const configuration = {
  members:members.map(({actor,...member})=>member),
  campuses:[
    {id:'north',name:'North campus',staffIds:['north-tech','teacher','both-tech','owner']},
    {id:'south',name:'South campus',staffIds:['south-tech'],inChargeId:'both-tech'},
  ],
  classes:[{id:'class-north',campusId:'north',classTeacherId:'teacher'},{id:'class-south',campusId:'south',subjectTeachers:[{memberId:'teacher'}]}],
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
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,owner,configuration]);
    for (const member of members.filter(member=>member.id!=='owner')) {
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,otherSchool,member.actor,member.id,member.email]);
    }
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

    await db.exec('set role authenticated');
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
    console.log('PASS: campus-scoped IT records, expiry boundaries, private reset requests, review and resolution, revocation, and client grants.');
  } finally {await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
