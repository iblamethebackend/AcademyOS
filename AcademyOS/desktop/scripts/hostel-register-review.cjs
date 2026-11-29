// Run from desktop with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');

const uuid=id=>'00000000-0000-4000-8000-'+String(id).padStart(12,'0');
const school=uuid(1),otherSchool=uuid(2),owner=uuid(3);
const members=[
  {id:'north-warden',name:'North warden',role:'Hostel & meals',actor:uuid(4)},
  {id:'south-warden',name:'South warden',role:'Hostel & meals',actor:uuid(5)},
  {id:'teacher',name:'Teacher',role:'Teacher',actor:uuid(6)},
  {id:'additional-warden',name:'Two-campus warden',role:'Teacher',actor:uuid(7)},
  {id:'owner',name:'School Admin',role:'School Admin',actor:owner},
  {id:'unassigned',name:'Unassigned warden',role:'Hostel & meals',actor:uuid(8)},
].map(member=>({...member,status:'Active',email:member.id+'@example.test'}));
const configuration={
  brand:{parentPortal:true},
  members:members.map(({actor,...member})=>member),
  campuses:[
    {id:'north',name:'North campus',staffIds:['north-warden','teacher','additional-warden','owner']},
    {id:'south',name:'South campus',staffIds:['south-warden'],inChargeId:'additional-warden'},
  ],
  classes:[
    {id:'class-north',campusId:'north',studentIds:['a','b']},
    {id:'class-south',campusId:'south',studentIds:['c']},
  ],
  students:[
    {id:'a',name:'Asha Patel',admissionNo:'N-01'},
    {id:'b',name:'Ishaan Patel',admissionNo:'N-02'},
    {id:'c',name:'Ira Patel',admissionNo:'S-01'},
  ],
  roleAssignments:[{memberId:'additional-warden',userId:uuid(7),roles:['Hostel & meals']}],
};
const deny=(promise,code='42501')=>assert.rejects(promise,error=>error.code===code);

async function main() {
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);
      grant select,update on public.academyos_workspaces,public.academyos_invitations to service_role;
      create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,role text,
       email text,user_id uuid,accepted_at timestamptz,revoked_at timestamptz);
      grant select,insert,update on public.academyos_family_links to service_role;
    `);
    for (const [file,helper] of [
      ['20261126021900_shared_approvals.sql','academyos_approval_campuses'],
      ['20261126012000_school_certificates.sql','academyos_certificate_campus'],
      ['20261126060000_performing_arts_assets.sql','academyos_department_asset_borrowers'],
    ]) {
      const sql=fs.readFileSync('supabase/migrations/'+file,'utf8');
      const start=sql.indexOf('create function public.'+helper+'(');
      const end=sql.indexOf('$$;',sql.indexOf('$$',start)+2);
      assert.ok(start>=0 && end>start);
      await db.exec(sql.slice(start,end+3));
    }
    await db.exec(fs.readFileSync('supabase/migrations/20261202050000_hostel_room_bed_register.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202060000_hostel_leave_approvals.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202070000_hostel_mess_attendance.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202080000_hostel_mess_planning.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202090000_hostel_incident_reporting.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202100000_hostel_night_roll_call.sql','utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202110000_family_hostel_boarding.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,owner,configuration]);
    for (const member of members.filter(member=>member.id!=='owner')) {
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,otherSchool,member.actor,member.id,member.email]);
    }
    await db.exec('set role service_role');
    async function rpc(name,member,args,{workspace=school,actor=members.find(person=>person.id===member)?.actor,revision=1}={}) {
      const params=[workspace,revision,actor,member,...args];
      const {rows:[row]}=await db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params);
      return row.result;
    }
    const read=(member,{campus=null,room=null,view='rooms',filter='all',query='',page=0,...scope}={})=>
      rpc('read_hostel_register',member,[campus,room,view,filter,query,page],scope);
    const write=(member,action,id,room,bed,values,scope)=>
      rpc('write_hostel_register',member,[action,id,room,bed,values],scope);

    const northRoom=uuid(20),southRoom=uuid(21),northBed=uuid(22),northBedTwo=uuid(23),southBed=uuid(24);
    const firstAssignment=uuid(25),secondAssignment=uuid(26),thirdAssignment=uuid(27);
    await write('north-warden','add_room',northRoom,null,null,{campusId:'north',name:'Room 12'});
    await write('north-warden','add_room',northRoom,null,null,{campusId:'north',name:'Room 12'});
    await write('south-warden','add_room',southRoom,null,null,{campusId:'south',name:'Room 12'});
    await deny(write('north-warden','add_room',uuid(30),null,null,{campusId:'north',name:'room 12'}),'23505');
    await deny(write('north-warden','add_room',uuid(30),null,null,{campusId:'south',name:'Room 13'}));
    await write('north-warden','add_bed',northBed,northRoom,null,{label:'Bed A'});
    await write('north-warden','add_bed',northBed,northRoom,null,{label:'Bed A'});
    await write('north-warden','add_bed',northBedTwo,northRoom,null,{label:'Bed B'});
    await write('south-warden','add_bed',southBed,southRoom,null,{label:'Bed A'});
    await deny(write('north-warden','add_bed',uuid(30),northRoom,null,{label:'bed a'}),'23505');
    await deny(write('north-warden','add_bed',uuid(30),southRoom,null,{label:'Bed C'}));
    assert.deepEqual((await read('north-warden')).counts,{rooms:1,beds:2,occupied:0,free:2});
    assert.deepEqual((await read('additional-warden')).counts,{rooms:2,beds:3,occupied:0,free:3});
    assert.deepEqual((await read('additional-warden',{campus:'south'})).records.map(row=>row.id),[southRoom]);
    assert.deepEqual((await read('unassigned')).records,[]);
    assert.deepEqual((await read('north-warden',{workspace:otherSchool})).records,[]);
    await deny(read('north-warden',{campus:'south'}));
    await deny(read('north-warden',{view:'beds',room:southRoom}));
    await deny(read('north-warden',{view:'students',room:southRoom,query:'Patel'}));
    await deny(read('teacher'));
    await deny(read('owner'));

    const lookup=await read('north-warden',{view:'students',room:northRoom,query:'patel'});
    assert.deepEqual(lookup.records.map(s=>s.id),['a','b']);
    assert.equal((await read('north-warden',{view:'students',room:northRoom,query:'N-02'})).records[0].id,'b');
    assert.deepEqual((await read('north-warden',{view:'students',room:northRoom,query:'a'})).records,[]);
    await deny(write('north-warden','assign',firstAssignment,northRoom,northBed,{studentId:'c'}),'22023');
    await deny(write('north-warden','assign',firstAssignment,northRoom,southBed,{studentId:'a'}));
    await write('north-warden','assign',firstAssignment,northRoom,northBed,{studentId:'a'});
    await write('north-warden','assign',firstAssignment,northRoom,northBed,{studentId:'a'});
    await deny(write('north-warden','assign',secondAssignment,northRoom,northBed,{studentId:'b'}),'40001');
    await deny(write('north-warden','assign',secondAssignment,northRoom,northBedTwo,{studentId:'a'}),'40001');
    assert.deepEqual((await read('north-warden')).counts,{rooms:1,beds:2,occupied:1,free:1});
    assert.deepEqual((await read('north-warden',{view:'beds',room:northRoom,filter:'occupied'})).records,
      [{id:northBed,label:'Bed A',assignmentId:firstAssignment,studentName:'Asha Patel',reference:'N-01'}]);
    assert.deepEqual((await read('north-warden',{view:'beds',room:northRoom,filter:'free'})).records.map(row=>row.id),[northBedTwo]);
    assert.equal((await read('north-warden',{view:'students',room:northRoom,query:'asha'})).records[0].assigned,true);
    await deny(write('south-warden','release',firstAssignment,northRoom,northBed,{}));

    const timezone='Asia/Kolkata',leaveId=uuid(50),conflictId=uuid(51),tonightId=uuid(52),morningId=uuid(53),secondNightId=uuid(54);
    const readLeave=(member,{view='pending',campus=null,page=0,query='',...scope}={})=>
      rpc('read_hostel_leave',member,[campus,view,page,query,timezone],scope);
    const leave=(member,action,id,values={},scope)=>
      rpc('write_hostel_leave',member,[action,id,timezone,values],scope);
    const {rows:[clock]}=await db.query(`
      select to_char((now() at time zone $1)-interval '15 minutes','YYYY-MM-DD"T"HH24:MI') as earlier,
       to_char((now() at time zone $1)+interval '45 minutes','YYYY-MM-DD"T"HH24:MI') as later,
       to_char(date_trunc('day',now() at time zone $1)+interval '20 hours','YYYY-MM-DD"T"HH24:MI') as tonight,
       to_char(date_trunc('day',now() at time zone $1)+interval '1 day 2 hours','YYYY-MM-DD"T"HH24:MI') as split_night,
       to_char(date_trunc('day',now() at time zone $1)+interval '1 day 6 hours','YYYY-MM-DD"T"HH24:MI') as morning,
       to_char(date_trunc('day',now() at time zone $1)+interval '1 day 7 hours','YYYY-MM-DD"T"HH24:MI') as after_night
    `,[timezone]);
    const trip={assignmentId:firstAssignment,reason:'Family visit',startsAt:clock.earlier,expectedReturnAt:clock.later};
    assert.deepEqual((await readLeave('north-warden',{view:'students',query:'Patel'})).records.map(row=>row.assignmentId),[firstAssignment]);
    assert.deepEqual((await readLeave('south-warden',{view:'students',query:'Patel'})).records,[]);
    await deny(readLeave('north-warden',{campus:'south'}));
    await deny(readLeave('teacher'));
    await deny(leave('south-warden','request',leaveId,trip));
    await deny(leave('north-warden','request',leaveId,{...trip,expectedReturnAt:clock.earlier}),'22023');
    await leave('north-warden','request',leaveId,trip);
    await leave('north-warden','request',leaveId,trip);
    await leave('north-warden','request',conflictId,{...trip,reason:'Overlapping request'});
    assert.equal((await readLeave('north-warden')).counts.pending,2);
    assert.deepEqual((await readLeave('south-warden')).records,[]);
    await deny(leave('south-warden','approve',leaveId));
    await deny(leave('north-warden','depart',leaveId),'40001');
    await deny(leave('north-warden','return',leaveId),'40001');
    await leave('north-warden','approve',leaveId);
    await leave('north-warden','approve',leaveId);
    await deny(leave('north-warden','approve',conflictId),'40001');
    await leave('north-warden','decline',conflictId,{reason:'Student already has leave'});
    assert.equal((await readLeave('north-warden')).counts.pending,0);
    assert.equal((await readLeave('north-warden',{view:'history'})).records.find(row=>row.id===conflictId).declineReason,'Student already has leave');
    await leave('north-warden','depart',leaveId);
    await leave('north-warden','depart',leaveId);
    assert.equal((await readLeave('north-warden',{view:'out'})).records[0].id,leaveId);
    assert.equal((await readLeave('north-warden',{view:'out'})).records[0].overdue,false);
    await db.exec('reset role');
    await db.query("update public.academyos_hostel_leave set expected_return_at=now()-interval '1 minute' where id=$1",[leaveId]);
    await db.exec('set role service_role');
    assert.equal((await readLeave('north-warden',{view:'tonight'})).records[0].overdue,true);
    await deny(leave('south-warden','return',leaveId));
    await leave('north-warden','return',leaveId);
    await leave('north-warden','return',leaveId);
    assert.equal((await readLeave('north-warden',{view:'out'})).counts.out,0);
    assert.ok((await readLeave('north-warden',{view:'history'})).records.find(row=>row.id===leaveId).returnedAt);

    await leave('north-warden','request',tonightId,{...trip,startsAt:clock.tonight,expectedReturnAt:clock.split_night});
    await leave('north-warden','request',secondNightId,{...trip,startsAt:clock.split_night,expectedReturnAt:clock.morning});
    await leave('north-warden','request',morningId,{...trip,startsAt:clock.morning,expectedReturnAt:clock.after_night});
    await leave('north-warden','approve',tonightId);
    await leave('north-warden','approve',morningId);
    await leave('north-warden','approve',secondNightId);
    const overnight=await readLeave('north-warden',{view:'tonight'});
    assert.equal(overnight.counts.tonight,1);
    assert.deepEqual(overnight.records.map(row=>row.id),[tonightId]);
    assert.deepEqual((await readLeave('north-warden',{view:'tonight',page:1})).records,[]);
    assert.deepEqual((await readLeave('additional-warden',{view:'tonight',campus:'south'})).records,[]);
    await deny(leave('north-warden','depart',morningId),'40001');

    const schoolDate='2026-11-29',previousDate='2026-11-28',southAssignment=uuid(60);
    const readMess=(member,{campus=null,meal='breakfast',date=schoolDate,page=0,...scope}={})=>
      rpc('read_hostel_mess_attendance',member,[campus,date,meal,page],scope);
    const mark=(member,assignment,meal,status,expected,{date=schoolDate,...scope}={})=>
      rpc('mark_hostel_mess_attendance',member,[assignment,date,meal,status,expected],scope);
    await write('south-warden','assign',southAssignment,southRoom,southBed,{studentId:'c'});
    const blank={present:0,absent:0,unmarked:1};
    const roster=await readMess('north-warden');
    assert.equal(roster.date,schoolDate);
    assert.deepEqual(roster.counts,{breakfast:blank,lunch:blank,dinner:blank});
    assert.equal(roster.records[0].status,null);
    assert.equal(roster.records[0].revision,0);
    assert.deepEqual((await readMess('additional-warden',{campus:'south'})).records.map(row=>row.studentId),['c']);
    assert.deepEqual((await readMess('unassigned')).records,[]);
    await deny(readMess('north-warden',{campus:'south'}));
    await deny(readMess('teacher'));
    await deny(mark('north-warden',southAssignment,'lunch','present',0));
    await deny(mark('north-warden',firstAssignment,'lunch','present',0,{workspace:otherSchool}));
    await deny(mark('north-warden',firstAssignment,'snack','present',0),'22023');
    await mark('north-warden',firstAssignment,'breakfast','present',0);
    await mark('north-warden',firstAssignment,'breakfast','present',0);
    await deny(mark('north-warden',firstAssignment,'breakfast','absent',0),'40001');
    await mark('north-warden',firstAssignment,'breakfast','absent',1);
    await mark('north-warden',firstAssignment,'breakfast','absent',1);
    await deny(mark('north-warden',firstAssignment,'breakfast','present',1),'40001');
    await mark('north-warden',firstAssignment,'dinner','present',0,{date:previousDate});
    await mark('south-warden',southAssignment,'lunch','present',0);
    assert.deepEqual((await readMess('north-warden')).counts,{breakfast:{present:0,absent:1,unmarked:0},lunch:blank,dinner:blank});
    assert.deepEqual((await readMess('additional-warden')).counts.lunch,{present:1,absent:0,unmarked:1});
    assert.equal((await readMess('north-warden',{meal:'dinner',date:previousDate})).records[0].status,'present');
    assert.deepEqual((await readMess('north-warden',{page:1})).records,[]);

const tomorrow='2026-11-30',porridge='Oat porridge\nBananas',changedBreakfast='Idli\nCoconut chutney';
    const readMenus=(member,{campus=null,date=null,today=schoolDate,...scope}={})=>
      rpc('read_hostel_mess_menus',member,[campus,today,date],scope);
    const saveMenu=(member,campus,meal,menu,expected,{date=schoolDate,today=schoolDate,...scope}={})=>
      rpc('save_hostel_mess_menu',member,[campus,today,date,meal,menu,expected],scope);

    const emptyMenus=await readMenus('north-warden');
    assert.equal(emptyMenus.today,schoolDate);
    assert.equal(emptyMenus.date,schoolDate);
    assert.deepEqual(emptyMenus.campuses.map(campus=>campus.id),['north']);
    assert.deepEqual(emptyMenus.menus,[]);
    assert.deepEqual((await readMenus('unassigned')).campuses,[]);
    await deny(readMenus('south-warden',{campus:'north'}));
    await deny(readMenus('teacher'));
    await deny(saveMenu('north-warden','south','lunch','Rice',0));
    await deny(saveMenu('unassigned','north','lunch','Rice',0));
    await deny(saveMenu('north-warden','north','snack','Rice',0),'22023');
    await deny(saveMenu('north-warden','north','lunch',' \n\t ',0),'22023');
    await deny(saveMenu('north-warden','north','lunch','Rice',0,{date:previousDate}),'40001');

    await saveMenu('north-warden','north','breakfast',porridge,0);
    await saveMenu('north-warden','north','breakfast',porridge,0);
    assert.deepEqual((await readMenus('north-warden')).menus,[
      {campusId:'north',meal:'breakfast',menu:porridge,revision:1},
    ]);
    await deny(saveMenu('additional-warden','north','breakfast','Toast',0),'40001');
    await saveMenu('north-warden','north','breakfast',changedBreakfast,1);
    await saveMenu('north-warden','north','breakfast',changedBreakfast,1);
    await deny(saveMenu('additional-warden','north','breakfast',porridge,1),'40001');

    await saveMenu('north-warden','north','lunch','Rice and beans',0);
    await saveMenu('south-warden','south','dinner','Pasta',0);
    await saveMenu('north-warden','north','dinner','Roti and dal',0,{date:tomorrow});
    const combinedMenus=await readMenus('additional-warden');
    assert.deepEqual(combinedMenus.campuses.map(campus=>campus.id),['north','south']);
    assert.deepEqual(combinedMenus.menus.map(({campusId,meal,menu,revision})=>[campusId,meal,menu,revision]),[
      ['north','breakfast',changedBreakfast,2],['north','lunch','Rice and beans',1],['south','dinner','Pasta',1],
    ]);
    assert.deepEqual((await readMenus('south-warden')).menus.map(menu=>menu.menu),['Pasta']);
    assert.deepEqual((await readMenus('additional-warden',{campus:'north',date:tomorrow})).menus.map(menu=>menu.menu),['Roti and dal']);
    assert.deepEqual((await readMenus('north-warden',{today:tomorrow,date:schoolDate})).menus.map(menu=>menu.menu),[changedBreakfast,'Rice and beans']);
    assert.deepEqual((await readMenus('north-warden',{workspace:otherSchool})).menus,[]);

    await write('north-warden','release',firstAssignment,northRoom,northBed,{});
    const releasedMeal=(await readMess('north-warden')).records[0];
    assert.equal(releasedMeal.assignmentId,null);
    assert.equal(releasedMeal.status,'absent');
    assert.equal(releasedMeal.revision,2);
    assert.deepEqual((await readMess('north-warden',{meal:'lunch'})).records,[]);
    await deny(mark('north-warden',firstAssignment,'breakfast','present',2));
    assert.equal((await readLeave('north-warden',{view:'tonight'})).counts.tonight,0);
    await deny(leave('north-warden','depart',tonightId),'40001');
    await write('north-warden','assign',secondAssignment,northRoom,northBed,{studentId:'b'});
    await write('north-warden','release',firstAssignment,northRoom,northBed,{});
    await write('north-warden','assign',thirdAssignment,northRoom,northBedTwo,{studentId:'a'});
    assert.equal((await read('north-warden')).counts.occupied,2);
    const northIncident=uuid(70),southIncident=uuid(71),invalidIncident=uuid(72),firstFollowup=uuid(73),secondFollowup=uuid(74);
    const incidents=(member,{campus=null,incident=null,view='all',page=0,...scope}={})=>
      rpc('read_hostel_incidents',member,[campus,incident,view,page,timezone],scope);
    const incidentWrite=(member,action,id,incident,values,scope)=>
      rpc('write_hostel_incident',member,[action,id,incident,timezone,values],scope);
    const report={campusId:'north',assignmentIds:[secondAssignment,thirdAssignment],occurredAt:'2026-10-01T21:15',
      title:'Quiet hours dispute',details:'Separated the two boarders.\nBoth returned to their rooms.'};
    const followup={task:'Check in with the boarders',dueOn:'2026-10-02'};
    await deny(incidents('teacher'));
    await deny(incidents('north-warden',{campus:'south'}));
    assert.deepEqual((await incidents('unassigned')).records,[]);
    await deny(incidentWrite('unassigned','report',invalidIncident,null,report));
    await deny(incidentWrite('north-warden','report',invalidIncident,null,{...report,assignmentIds:[southAssignment]}));
    await deny(incidentWrite('north-warden','report',invalidIncident,null,{...report,assignmentIds:[firstAssignment]}));
    await deny(incidentWrite('north-warden','report',invalidIncident,null,{...report,assignmentIds:[thirdAssignment,thirdAssignment]}),'22023');
    await deny(incidentWrite('north-warden','report',invalidIncident,null,{...report,occurredAt:'2099-01-01T00:10'}),'22023');
    await deny(incidents('north-warden',{incident:invalidIncident})); // A failed student check rolls back the report.

    await incidentWrite('north-warden','report',northIncident,null,report);
    await incidentWrite('north-warden','report',northIncident,null,{...report,assignmentIds:[thirdAssignment,secondAssignment]});
    await deny(incidentWrite('north-warden','report',northIncident,null,{...report,title:'Different report'}),'40001');
    await incidentWrite('south-warden','report',southIncident,null,{...report,campusId:'south',assignmentIds:[southAssignment],title:'South campus incident'});
    await deny(incidents('north-warden',{incident:southIncident}));
    await deny(incidents('north-warden',{incident:northIncident,workspace:otherSchool}));
    assert.deepEqual((await incidents('north-warden')).records.map(item=>item.id),[northIncident]);
    assert.equal((await incidents('additional-warden')).records.length,2);
    assert.equal((await incidents('north-warden')).records[0].details,undefined);
    const northDetail=await incidents('north-warden',{incident:northIncident});
    assert.equal(new Date(northDetail.occurredAt).toISOString(),'2026-10-01T15:45:00.000Z');
    assert.equal(northDetail.details,report.details);
    assert.deepEqual(northDetail.boarders.map(item=>item.name),['Asha Patel','Ishaan Patel']);

    await deny(incidentWrite('south-warden','add_followup',firstFollowup,northIncident,followup));
    await deny(incidentWrite('north-warden','add_followup',firstFollowup,northIncident,{...followup,dueOn:'2026-09-30'}),'22023');
    await incidentWrite('north-warden','add_followup',firstFollowup,northIncident,followup);
    await incidentWrite('north-warden','add_followup',firstFollowup,northIncident,followup);
    await deny(incidentWrite('north-warden','add_followup',firstFollowup,northIncident,{...followup,task:'Different task'}),'40001');
    await incidentWrite('south-warden','add_followup',secondFollowup,southIncident,{...followup,dueOn:'2026-10-01'});
    const queue=await incidents('additional-warden',{view:'pending'});
    assert.equal(queue.pendingCount,2);
    assert.deepEqual(queue.records.map(({id,openCount,overdueCount,nextDue})=>[id,openCount,overdueCount,nextDue]),[
      [southIncident,1,1,'2026-10-01'],[northIncident,1,1,'2026-10-02'],
    ]);
    await deny(incidentWrite('north-warden','complete_followup',secondFollowup,northIncident,{outcome:'Wrong incident'}));
    await deny(incidentWrite('north-warden','complete_followup',firstFollowup,northIncident,{outcome:' \n '}),'22023');
    const completion={outcome:'Both reported the issue resolved.'};
    await incidentWrite('north-warden','complete_followup',firstFollowup,northIncident,completion);
    await incidentWrite('north-warden','complete_followup',firstFollowup,northIncident,completion);
    await deny(incidentWrite('additional-warden','complete_followup',firstFollowup,northIncident,{outcome:'Conflicting result'}),'40001');
    assert.equal((await incidents('north-warden',{view:'pending'})).pendingCount,0);
    const [completed]= (await incidents('north-warden',{incident:northIncident})).followups;
    assert.ok(completed.completedAt);
    assert.equal(completed.outcome,completion.outcome);
    assert.deepEqual((await incidents('additional-warden',{page:1})).records,[]);

    const {rows:[nightBoundaries]}=await db.query(`
      select public.academyos_hostel_roll_call_night('2026-11-29 17:59+00',$1)::text as evening,
       public.academyos_hostel_roll_call_night('2026-11-29 18:30+00',$1)::text as midnight,
       public.academyos_hostel_roll_call_night('2026-11-30 00:29:59+00',$1)::text as before_six,
       public.academyos_hostel_roll_call_night('2026-11-30 00:30:00+00',$1)::text as next_night,
       public.academyos_hostel_roll_call_night('2026-11-29 00:30:00+00','UTC')::text as utc_night
    `,[timezone]);
    assert.deepEqual(nightBoundaries,{evening:'2026-11-29',midnight:'2026-11-29',
      before_six:'2026-11-29',next_night:'2026-11-30',utc_night:'2026-11-28'});
    const readRoll=(member,{campus=null,view='all',page=0,...scope}={})=>
      rpc('read_hostel_roll_call',member,[campus,view,page,timezone],scope);
    const initialRoll=await readRoll('north-warden');
    const night=initialRoll.date,rollLeaveId=uuid(80);
    const rollMark=(member,assignment,status,expected,{date=night,...scope}={})=>
      rpc('mark_hostel_roll_call',member,[assignment,date,timezone,status,expected],scope);
    assert.deepEqual(initialRoll.counts,{present:0,absent:0,onLeave:0,unaccounted:2});
    assert.deepEqual(initialRoll.records.map(row=>row.studentId),['a','b']);
    assert.equal((await readRoll('additional-warden')).counts.unaccounted,3);
    assert.deepEqual((await readRoll('additional-warden',{campus:'south'})).records.map(row=>row.studentId),['c']);
    assert.deepEqual((await readRoll('unassigned')).records,[]);
    assert.deepEqual((await readRoll('north-warden',{workspace:otherSchool})).records,[]);
    await deny(readRoll('teacher'));
    await deny(readRoll('north-warden',{campus:'south'}));
    await deny(rollMark('south-warden',secondAssignment,'present',0));
    await deny(rollMark('north-warden',firstAssignment,'present',0));
    await deny(rollMark('north-warden',secondAssignment,'on_leave',0),'22023');
    await deny(rollMark('north-warden',secondAssignment,'present',0,{date:'2001-02-03'}),'40001');

    await rollMark('north-warden',secondAssignment,'present',0);
    await rollMark('north-warden',secondAssignment,'present',0);
    await deny(rollMark('additional-warden',secondAssignment,'absent',0),'40001');
    await rollMark('north-warden',thirdAssignment,'absent',0);
    assert.deepEqual((await readRoll('north-warden')).counts,{present:1,absent:1,onLeave:0,unaccounted:1});
    assert.deepEqual((await readRoll('north-warden',{view:'unaccounted'})).records.map(row=>[row.studentId,row.status]),[['a','absent']]);

    const guardian=uuid(100),anotherGuardian=uuid(101),email='guardian@example.test',otherEmail='other@example.test';
    const childLink=uuid(102),siblingLink=uuid(103),otherLink=uuid(104),pendingLink=uuid(105),
      revokedLink=uuid(106),studentLink=uuid(107),differentSchoolLink=uuid(108),removedLink=uuid(109);
    await db.query(`
      insert into public.academyos_family_links values
       ($1,$9,'b','guardian',$12,$11,now(),null),
       ($2,$9,'a','guardian',$12,$11,now(),null),
       ($3,$9,'c','guardian',$13,$14,now(),null),
       ($4,$9,'b','guardian',$12,null,null,null),
       ($5,$9,'b','guardian',$12,$11,now(),now()),
       ($6,$9,'b','student',$12,$11,now(),null),
       ($7,$10,'b','guardian',$12,$11,now(),null),
       ($8,$9,'removed-student','guardian',$12,$11,now(),null)
    `,[childLink,siblingLink,otherLink,pendingLink,revokedLink,studentLink,differentSchoolLink,removedLink,
      school,otherSchool,guardian,email,otherEmail,anotherGuardian]);
    async function parentBoarding(link=childLink,{actor=guardian,address=email,revision=1}={}) {
      return (await db.query('select public.academyos_family_hostel_boarding($1,$2,$3,$4,$5) result',
        [link,actor,address,revision,timezone])).rows[0].result;
    }

    assert.deepEqual(await parentBoarding(),{
      assignment:{campusName:'North campus',roomName:'Room 12',bedLabel:'Bed A'},
      leave:null,rollCall:{date:night,status:'present'},
    });
    assert.deepEqual((await parentBoarding(siblingLink)).rollCall,{date:night,status:'absent'});
    assert.equal((await parentBoarding(siblingLink)).assignment.bedLabel,'Bed B');
    assert.equal(await parentBoarding(otherLink),null);
    assert.equal(await parentBoarding(childLink,{actor:anotherGuardian}),null);
    assert.equal(await parentBoarding(childLink,{address:otherEmail}),null);
    assert.equal(await parentBoarding(childLink,{revision:2}),null);
    for (const link of [pendingLink,revokedLink,studentLink,removedLink]) assert.equal(await parentBoarding(link),null);

    await db.query(`
      insert into public.academyos_hostel_roll_call(workspace_id,campus_id,student_id,assignment_id,night_date,status,marked_by,marked_at)
      values($1,'south','c',$2,$3::date-1,'present',$4,now()-interval '1 day')
    `,[school,southAssignment,night,uuid(5)]);
    const {rows:[priorNight]}=await db.query("select ($1::date-1)::text as date",[night]);
    assert.deepEqual(await parentBoarding(otherLink,{actor:anotherGuardian,address:otherEmail}),{
      assignment:{campusName:'South campus',roomName:'Room 12',bedLabel:'Bed A'},
      leave:null,rollCall:{date:priorNight.date,status:'present'},
    });
    const emptyBoarding={assignment:null,leave:null,rollCall:null};
    assert.deepEqual(await parentBoarding(differentSchoolLink),emptyBoarding);
    await db.query("update public.academyos_workspaces set revision=2,configuration=jsonb_set(configuration,'{brand,parentPortal}','false') where id=$1",
      [otherSchool]);
    assert.equal(await parentBoarding(differentSchoolLink,{revision:2}),null);

    await leave('north-warden','request',rollLeaveId,{...trip,assignmentId:secondAssignment,reason:'PRIVATE LEAVE NOTE'});
    assert.equal((await parentBoarding()).leave.status,'pending');
    await leave('north-warden','approve',rollLeaveId);
    assert.equal((await parentBoarding()).leave.status,'approved');
    assert.equal((await parentBoarding()).rollCall.status,'present');
    assert.deepEqual((await readRoll('north-warden',{view:'leave'})).records,[]);
    assert.equal((await readRoll('north-warden')).counts.present,1);
    await leave('north-warden','depart',rollLeaveId);
    const {leave:parentLeave,rollCall:parentRoll}=await parentBoarding();
    assert.equal(parentLeave.status,'on_leave');
    assert.ok(parentLeave.expectedReturnAt);
    assert.deepEqual(Object.keys(parentLeave).sort(),['expectedReturnAt','returnedAt','startsAt','status']);
    assert.deepEqual(parentRoll,{date:night,status:'on_leave'});
    assert.doesNotMatch(JSON.stringify(await parentBoarding()),/PRIVATE LEAVE NOTE|Ira Patel|Asha Patel|markedBy/);
    let outTonight=(await readRoll('north-warden',{view:'leave'})).records[0];
    assert.equal(outTonight.status,'on_leave');
    assert.equal(outTonight.overdue,false);
    assert.ok(outTonight.expectedReturnAt);
    await deny(rollMark('north-warden',secondAssignment,'absent',1),'40001');
    assert.deepEqual((await readRoll('north-warden')).counts,{present:0,absent:1,onLeave:1,unaccounted:1});
    await db.exec('reset role');
    await db.query("update public.academyos_hostel_leave set expected_return_at=now()-interval '1 minute' where id=$1",[rollLeaveId]);
    await db.exec('set role service_role');
    outTonight=(await readRoll('north-warden',{view:'unaccounted'})).records.find(row=>row.studentId==='b');
    assert.equal(outTonight.status,'on_leave');
    assert.equal(outTonight.overdue,true);
    assert.equal((await parentBoarding()).leave.status,'overdue');
    await leave('north-warden','return',rollLeaveId);
    assert.equal((await parentBoarding()).leave.status,'returned');
    assert.deepEqual((await parentBoarding()).rollCall,{date:night,status:'awaiting_recheck'});
    const recheck=(await readRoll('north-warden',{view:'unaccounted'})).records.find(row=>row.studentId==='b');
    assert.equal(recheck.status,'unmarked');
    assert.equal(recheck.expectedReturnAt,null);
    assert.equal(recheck.revision,1);
    await rollMark('north-warden',secondAssignment,'present',1);
    assert.deepEqual((await readRoll('north-warden')).records.map(row=>[row.status,row.revision]),[['absent',1],['present',2]]);
    assert.equal((await readRoll('north-warden')).counts.unaccounted,1);
    assert.deepEqual((await parentBoarding()).rollCall,{date:night,status:'present'});
    assert.deepEqual((await readRoll('north-warden',{page:1})).records,[]);

    const {rows:history}=await db.query('select assigned_by,released_by from public.academyos_hostel_assignments where id=$1',[firstAssignment]);
    assert.deepEqual(history,[{assigned_by:uuid(4),released_by:uuid(4)}]);

    const changed=structuredClone(configuration);
    changed.classes[0].studentIds=['b'];changed.classes[1].studentIds.push('a');
    changed.roleAssignments.push({memberId:'owner',userId:owner,roles:['Hostel & meals']});
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,changed]);
    await deny(read('north-warden'),'40001');
    const transferred=(await read('north-warden',{view:'beds',room:northRoom,revision:2})).records.find(bed=>bed.id===northBedTwo);
    assert.equal(transferred.assignmentId,thirdAssignment);
    assert.equal(transferred.studentName,null);
    assert.equal(transferred.reference,null);
    assert.deepEqual((await readMess('north-warden',{revision:2})).records.map(row=>row.studentId),['b']);
    assert.equal((await read('owner',{revision:2})).counts.rooms,1);
    assert.deepEqual(await parentBoarding(siblingLink,{revision:2}),emptyBoarding);
    assert.equal((await parentBoarding(childLink,{revision:2})).leave.status,'returned');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[childLink]);
    assert.equal(await parentBoarding(childLink,{revision:2}),null);
    assert.deepEqual((await readRoll('north-warden',{revision:2})).records.map(row=>row.studentId),['b']);
    await deny(rollMark('north-warden',thirdAssignment,'present',1,{revision:2}));
    assert.equal((await incidents('north-warden',{revision:2,incident:northIncident})).boarders[0].name,'Asha Patel');
    await deny(incidents('south-warden',{revision:2,incident:northIncident}));
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and member_id='north-warden'",[school]);
    await deny(read('north-warden',{revision:2}));
    await deny(readMenus('north-warden',{revision:2}));
    await deny(readRoll('north-warden',{revision:2}));
    await deny(incidents('north-warden',{revision:2,incident:northIncident}));
    await deny(incidentWrite('north-warden','add_followup',uuid(75),northIncident,followup,{revision:2}));
    await deny(saveMenu('north-warden','north','dinner','Soup',0,{revision:2}));
    await deny(write('north-warden','release',thirdAssignment,northRoom,northBedTwo,{},{revision:2}));

    await db.exec('set role authenticated');
    await deny(read('owner',{revision:2}));
    await deny(readLeave('owner',{revision:2}));
    await deny(leave('owner','approve',tonightId,{}, {revision:2}));
    await deny(readMess('owner',{revision:2}));
    await deny(mark('owner',secondAssignment,'lunch','present',0,{revision:2}));
    await deny(readMenus('owner',{revision:2}));
    await deny(saveMenu('owner','north','dinner','Soup',0,{revision:2}));
    await deny(incidents('owner',{revision:2}));
    await deny(incidentWrite('owner','report',invalidIncident,null,report,{revision:2}));
    await deny(readRoll('owner',{revision:2}));
    await deny(parentBoarding(siblingLink,{revision:2}));
    await deny(rollMark('owner',secondAssignment,'absent',2,{revision:2}));
    await deny(db.query("select public.academyos_hostel_roll_call_leave($1,'north','a',now())",[school]));
    for (const table of ['rooms','beds','assignments','leave','mess_attendance','mess_menus','incidents','incident_boarders','incident_followups','roll_call']) await deny(db.query('select * from public.academyos_hostel_'+table));
    console.log('PASS: hostel campus and role scope, room and bed register, occupancy filters, student lookup, duplicate assignments, release, transfer privacy, leave review, overnight boundaries, campus-scoped per-meal attendance, dated meal menus with revision checks, campus-scoped incident reporting and follow-ups, night roll call and campus-scoped boarding details for linked parents.');
  } finally {await db.close()}
}

main().catch(error=>{console.error(error);process.exitCode=1});
