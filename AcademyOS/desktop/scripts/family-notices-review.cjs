const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,otherSchool,director,guardian,studentUser,teacher,owner,otherDirector,office,principal,limited,otherOffice] =
  Array.from({length:12},(_,i)=>uuid(i+1));
const [schoolwide,campus,grade,section,groupNotice,south,foreign,rejectedNotice] =
  Array.from({length:8},(_,i)=>uuid(100+i));
const [group,emptyGroup,disabledGroup,foreignGroup] = Array.from({length:4},(_,i)=>uuid(200+i));
const children = ['nina','kai','asha','dev','moved','unplaced'];
const linkIds = Object.fromEntries(children.map((child,i)=>[child,uuid(300+i)]));
const studentLink=uuid(310),foreignLink=uuid(311),pendingLink=uuid(312);
const email='parent@test.example',studentEmail='student@test.example';

const config = {
  members:[
    {id:'director',role:'Director',status:'Active',email:'director@test.example'},
    {id:'teacher',role:'Teacher',status:'Active',email:'teacher@test.example'},
    {id:'owner',role:'School Admin',status:'Active',email:'owner@test.example'},
    {id:'office',name:'Front Office team',role:'Front office',status:'Active',email:'office@test.example'},
    {id:'principal',name:'Principal Rao',role:'Principal',status:'Active',email:'principal@test.example'},
    {id:'limited',role:'Principal',status:'Active',email:'limited@test.example'},
    {id:'otherOffice',role:'Front office',status:'Active',email:'otheroffice@test.example'},
  ],
  campuses:[
    {id:'north',name:'North campus',staffIds:['principal'],studentIds:['nina','kai','moved','unplaced']},
    {id:'south',name:'South campus',staffIds:['principal','limited'],studentIds:['asha','dev']},
  ],
  students:children.map((id,index)=>({id,name:'Student '+id,grade:['6','Class 6','7','6','Class 6','Grade 6'][index]})),
  classes:[
    {id:'north-a',grade:'Class 6',section:'A',campusId:'north',studentIds:['nina']},
    {id:'north-b',grade:'6',section:'B',campusId:'north',studentIds:['kai']},
    {id:'south-a',grade:'Class 7',section:'A',campusId:'south',studentIds:['asha','moved']},
    {id:'south-b',grade:'6',section:'C',campusId:'south',studentIds:['dev']},
    {id:'empty-section',grade:'6',section:'D',campusId:'south',studentIds:[]},
  ],
  departments:[
    {id:'clubs',name:'Clubs',templateId:'custom',customTools:{roster:'Roster and Groups'}},
    {id:'disabled',name:'Clubs',templateId:'custom',customTools:{register:'Register'}},
  ],
};

function definition(file,name) {
  const sql=readFileSync('supabase/migrations/'+file,'utf8');
  const start=sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}

async function test() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.academyos_workspaces(id uuid primary key, owner_id uuid, revision integer, configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);
      create table public.academyos_custom_department_records(
        id uuid primary key,workspace_id uuid,department_id text,campus_id text,tool text,status text,title text
      );
      create table public.academyos_custom_department_group_members(
        group_id uuid,student_id text,primary key(group_id,student_id)
      );
      create table public.academyos_timetable_periods(
        id uuid, workspace_id uuid, school_date date, class_id text,
        starts_at time, ends_at time, subject text, room text, teacher_member_id text, cover_teacher_member_id text
      );
      create table public.academyos_attendance_entries(student_id text,period_id uuid,status text);
      create table public.academyos_attendance_registers(period_id uuid,status text);
      create table public.academyos_homework(
        id uuid,workspace_id uuid,class_id text,title text,subject text,instructions text,due_date date,status text,published_at timestamptz
      );
      create table public.academyos_homework_reviews(homework_id uuid,student_id text,status text);
      grant select on all tables in schema public to service_role;
    `);
    await db.exec(readFileSync('supabase/migrations/20261126001046_connected_family_portals.sql','utf8'));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_member'));
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_campuses'));
    for(const user of [director,guardian,studentUser,teacher,owner,otherDirector,office,principal,limited,otherOffice]){
      await db.query('insert into auth.users values ($1)',[user]);
    }
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,owner,config]);
    for(const actor of [{user:director,member:'director',workspace:school},
      {user:teacher,member:'teacher',workspace:school},{user:otherDirector,member:'director',workspace:otherSchool}]){
      await db.query("insert into public.academyos_invitations values ($1,$2,$3,$4,'accepted')",
        [actor.workspace,actor.user,actor.member,actor.member+'@test.example']);
    }
    for(const [child,id] of Object.entries(linkIds)){
      await db.query(`insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version)
        values ($1,$2,$3,'guardian',$4,$5,now(),'family-portal-v1')`,[id,school,child,email,guardian]);
    }
    await db.query(`insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version)
      values($1,$4,'nina','student',$5,$6,now(),'family-portal-v1'),
      ($2,$7,'nina','guardian',$8,$9,now(),'family-portal-v1'),
      ($3,$4,'nina','guardian','pending@test.example',null,null,null)`,
    [studentLink,foreignLink,pendingLink,school,studentEmail,studentUser,otherSchool,email,guardian]);
    await db.query(`insert into public.academyos_custom_department_records values
      ($1,$5,'clubs','north','roster','active','Robotics'),
      ($2,$5,'clubs','north','roster','active','Empty group'),
      ($3,$5,'disabled','north','roster','active','Hidden group'),
      ($4,$6,'clubs','north','roster','active','Other school group')`,
    [group,emptyGroup,disabledGroup,foreignGroup,school,otherSchool]);
    await db.query("insert into public.academyos_custom_department_group_members values ($1,'nina'),($1,'moved'),($2,'nina')",[group,foreignGroup]);
    await db.query(`insert into public.academyos_family_notices(id,workspace_id,title,body,published_by)
      values($1,$2,'Existing notice','Previously sent to the whole school.',$3)`,[schoolwide,school,director]);
    await db.exec(readFileSync('supabase/migrations/20261203070000_targeted_family_notices.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261203080000_family_notice_receipts.sql','utf8'));
    await db.exec('set role service_role');

    function rpc(name,params){
      return db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params)
        .then(({rows})=>rows[0].result);
    }
    const staff=(opts={})=>[opts.workspace??school,opts.revision??1,opts.user??director,opts.member??'director'];
    const read=(opts)=>rpc('read_family_notices',staff(opts));
    const publish=(id,kind,key,opts={},title='Targeted announcement')=>rpc('change_family_notice',[
      ...staff(opts),id,'publish',title,'Message for these families.',kind,key,
    ]);
    const withdraw=(id,opts)=>rpc('change_family_notice',[...staff(opts),id,'withdraw',null,null,null,null]);
    const day=(id,user=guardian,mail=email,revision=1)=>rpc('family_day',[id,user,mail,revision,null,'2026-11-30','2026-11-01','Asia/Kolkata']);
    const ids=async(id,user,mail,revision)=>(await day(id,user,mail,revision)).notices.map(notice=>notice.id);
    const deny=(promise,code)=>assert.rejects(promise,error=>error.code===code);
    const report=(id,opts={},page=0)=>rpc('read_family_notice_receipts',[...staff(opts),id,page]);
    const record=(notice,link,{action='read',user=guardian,mail=email,workspace=school,revision=1}={})=>
      rpc('record_family_notice_receipt',[workspace,revision,link,user,mail,notice,action]);

    const setup = await read();
    assert.equal(setup.notices[0].audienceLabel,'Whole school');
    assert.ok(setup.audiences.some(a=>a.kind==='grade'&&a.key==='6'));
    assert.equal(setup.audiences.filter(a=>a.kind==='grade').length,2);
    assert.ok(setup.audiences.some(a=>a.kind==='section'&&a.key==='north-a'));
    assert.ok(setup.audiences.some(a=>a.kind==='group'&&a.key===group));
    assert.ok(!setup.audiences.some(a=>[disabledGroup,foreignGroup].includes(a.key)));
    await deny(read({user:teacher,member:'teacher'}),'42501');
    await deny(publish(rejectedNotice,'campus','north',{user:owner,member:'owner'}),'42501');
    await deny(publish(rejectedNotice,'campus','north',{revision:0}),'40001');
    for(const [kind,key] of [['campus','unknown'],['school','north'],['grade','8'],['section','empty-section'],
      ['group',foreignGroup],['group',disabledGroup],['group',emptyGroup]]){
      await deny(publish(rejectedNotice,kind,key),'22023');
    }
    await publish(campus,'campus','north');
    await publish(grade,'grade','6');
    await publish(section,'section','north-a');
    await publish(groupNotice,'group',group);
    await publish(south,'campus','south');
    await publish(foreign,'group',foreignGroup,{workspace:otherSchool,user:otherDirector});
    await publish(groupNotice,'group',group);
    await deny(publish(groupNotice,'school',null),'40001');
    await deny(withdraw(foreign),'42501');

    assert.deepEqual(await ids(linkIds.nina),[groupNotice,section,grade,campus,schoolwide]);
    assert.deepEqual(await ids(studentLink,studentUser,studentEmail),[groupNotice,section,grade,campus,schoolwide]);
    assert.deepEqual(await ids(linkIds.kai),[grade,campus,schoolwide]);
    assert.deepEqual(await ids(linkIds.unplaced),[grade,campus,schoolwide]);
    assert.deepEqual(await ids(linkIds.dev),[south,grade,schoolwide]);
    assert.deepEqual(await ids(linkIds.moved),[south,schoolwide]);
    assert.deepEqual(await ids(foreignLink),[foreign]);
    assert.equal(await day(studentLink),null);
    assert.equal(await day(pendingLink,guardian,'pending@test.example'),null);
    assert.equal(await day(linkIds.nina,guardian,'wrong@test.example'),null);
    assert.equal((await read()).notices.some(notice=>notice.id===rejectedNotice),false);
    assert.deepEqual(await report(groupNotice),{readCount:0,acknowledgedCount:0,receipts:[],hasMore:false});
    const unread=(await day(linkIds.nina)).notices.find(notice=>notice.id===groupNotice);
    assert.equal(unread.readAt,null);
    assert.equal(unread.acknowledgedAt,null);
    for(const [notice,link,options] of [
      [groupNotice,linkIds.kai,{}],
      [south,linkIds.nina,{action:'acknowledge'}],
      [groupNotice,linkIds.nina,{mail:'wrong@test.example'}],
      [groupNotice,studentLink,{}],
      [groupNotice,pendingLink,{mail:'pending@test.example'}],
      [foreign,linkIds.nina,{}],
      [groupNotice,foreignLink,{workspace:otherSchool}],
    ]){
      await deny(record(notice,link,options),'42501');
    }
    await deny(record(groupNotice,linkIds.nina,{action:'unknown'}),'22023');
    await deny(record(groupNotice,linkIds.nina,{revision:0}),'40001');
    await deny(report(groupNotice,{user:teacher,member:'teacher'}),'42501');
    await deny(report(foreign),'42501');
    await deny(report(groupNotice,{},-1),'22023');

    const firstRead=await record(groupNotice,linkIds.nina);
    assert.ok(firstRead.readAt);
    assert.equal(firstRead.acknowledgedAt,null);
    assert.deepEqual(await record(groupNotice,linkIds.nina),firstRead);
    assert.equal((await day(linkIds.nina)).notices.find(notice=>notice.id===groupNotice).readAt,firstRead.readAt);
    assert.equal((await day(studentLink,studentUser,studentEmail)).notices.find(notice=>notice.id===groupNotice).readAt,null);
    const acknowledged=await record(groupNotice,linkIds.nina,{action:'acknowledge'});
    assert.equal(acknowledged.readAt,firstRead.readAt);
    assert.ok(Date.parse(acknowledged.acknowledgedAt)>=Date.parse(firstRead.readAt));
    assert.deepEqual(await record(groupNotice,linkIds.nina,{action:'acknowledge'}),acknowledged);
    assert.deepEqual(await record(groupNotice,linkIds.nina),acknowledged);
    const studentReceipt=await record(groupNotice,studentLink,{action:'acknowledge',user:studentUser,mail:studentEmail});
    assert.equal(studentReceipt.readAt,studentReceipt.acknowledgedAt);
    const groupReport=await report(groupNotice);
    assert.equal(groupReport.readCount,2);
    assert.equal(groupReport.acknowledgedCount,2);
    assert.deepEqual(groupReport.receipts.find(receipt=>receipt.linkId===linkIds.nina),{
      ...acknowledged,linkId:linkIds.nina,email,role:'guardian',studentName:'Student nina',
    });
    assert.equal(groupReport.receipts.find(receipt=>receipt.linkId===studentLink).role,'student');

    await record(schoolwide,linkIds.nina);
    assert.equal((await day(linkIds.kai)).notices.find(notice=>notice.id===schoolwide).readAt,null);
    await record(schoolwide,linkIds.kai);
    assert.equal((await report(schoolwide)).readCount,2);
    assert.equal((await report(schoolwide)).acknowledgedCount,0);
    await record(section,linkIds.nina);


    await db.exec('reset role');
    await db.query("delete from public.academyos_custom_department_group_members where group_id=$1 and student_id='nina'",[group]);
    await db.query("insert into public.academyos_custom_department_group_members values ($1,'kai')",[group]);
    await db.exec('set role service_role');
    await publish(groupNotice,'group',group);
    assert.ok((await ids(linkIds.nina)).includes(groupNotice));
    assert.ok(!(await ids(linkIds.kai)).includes(groupNotice));
    const newGroupNotice=uuid(110);
    await publish(newGroupNotice,'group',group);
    assert.ok(!(await ids(linkIds.nina)).includes(newGroupNotice));
    assert.ok((await ids(linkIds.kai)).includes(newGroupNotice));
    for(let i=0;i<22;i++)await publish(uuid(400+i),'campus','south');
    assert.deepEqual(await ids(linkIds.nina),[groupNotice,section,grade,campus,schoolwide]);
    assert.equal((await ids(linkIds.asha)).length,20);
    await withdraw(section);
    await withdraw(section);
    assert.ok(!(await ids(linkIds.nina)).includes(section));
    await deny(record(section,linkIds.nina,{action:'acknowledge'}),'42501');
    assert.equal((await report(section)).readCount,1);

    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[linkIds.nina]);
    await db.exec('set role service_role');
    assert.equal(await day(linkIds.nina),null);
    await deny(record(groupNotice,linkIds.nina),'42501');
    assert.equal((await report(groupNotice)).readCount,2);
    const updated={...config,roleAssignments:[{memberId:'owner',userId:owner,roles:['Director']}]};
    await db.exec('reset role');
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[school,updated]);
    await db.exec('set role service_role');
    assert.ok((await read({user:owner,member:'owner',revision:2})).audiences.length>0);
    assert.equal(await day(studentLink,studentUser,studentEmail),null);
    assert.ok((await ids(studentLink,studentUser,studentEmail,2)).includes(groupNotice));
    await db.query('select count(*) from public.academyos_family_notice_recipients');
    // Populate more than one report page without publishing another notice.
    await db.exec('reset role');
    for(let i=0;i<25;i++){
      const link=uuid(500+i),user=uuid(600+i),mail='guardian-'+i+'@test.example';
      await db.query('insert into auth.users values($1)',[user]);
      await db.query("insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version) values ($1,$2,'kai','guardian',$3,$4,now(),'family-portal-v1')",
        [link,school,mail,user]);
      await db.exec('set role service_role');
      await record(schoolwide,link,{user,mail,revision:2});
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    const firstPage=await report(schoolwide,{revision:2});
    const nextPage=await report(schoolwide,{revision:2},1);
    assert.equal(firstPage.receipts.length,24);
    assert.equal(firstPage.hasMore,true);
    assert.equal(nextPage.receipts.length,3);
    assert.equal(nextPage.readCount,27);
    assert.equal(nextPage.hasMore,false);
    assert.equal(new Set([...firstPage.receipts,...nextPage.receipts].map(receipt=>receipt.linkId)).size,27);

    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(read(),'42501');
      await deny(publish(rejectedNotice,'school',null),'42501');
      await deny(day(studentLink,studentUser,studentEmail,2),'42501');
      await deny(db.query('select * from public.academyos_family_notice_recipients'),'42501');
      await deny(db.query('select * from public.academyos_family_notice_receipts'),'42501');
      await deny(record(groupNotice,studentLink,{user:studentUser,mail:studentEmail,revision:2}),'42501');
      await deny(report(groupNotice,{revision:2}),'42501');
    }
    console.log('Targeted notices, receipt visibility, idempotent acknowledgements, report pagination and role isolation passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203090000_family_notice_approvals.sql','utf8'));
    for(const [actor,name] of [[office,'office'],[otherOffice,'otherOffice'],[principal,'principal'],[limited,'limited']]){
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",
        [school,actor,name,name.toLowerCase()+'@test.example']);
    }
    await db.exec('set role service_role');
    const noticeId=uuid(800),directorDraft=uuid(801),declined=uuid(802),bypass=uuid(803),targeted=uuid(804);
    const off={user:office,member:'office',role:'Front office'};
    const reviewer={user:principal,member:'principal',role:'Principal'};
    const restricted={user:limited,member:'limited',role:'Principal'};
    const authority=({role='Director',revision=2,...options}={})=>[...staff({revision,...options}),role];
    const approvals=(scope,tab='pending')=>rpc('read_family_notice_approvals',[...authority(scope),tab,0]);
    const change=(id,action,options,{title='Whole school circular',body='Exact text for parents and students.',note=null}={})=>
      rpc('change_family_notice_approval',[...authority(options),id,action,title,body,note]);

    await deny(publish(bypass,'school',null,{revision:2}),'42501');
    await deny(db.query("insert into public.academyos_family_notices(id,workspace_id,title,body,published_by) values($1,$2,'Bypass','No approval',$3)",
      [bypass,school,director]),'42501');
    await publish(targeted,'campus','north',{revision:2});
    assert.ok((await ids(linkIds.kai,guardian,email,2)).includes(targeted));
    await withdraw(targeted,{revision:2});
    await deny(change(noticeId,'submit',{user:teacher,member:'teacher',role:'Front office'}),'42501');
    await deny(change(noticeId,'submit',reviewer),'42501');

    await change(noticeId,'submit',off);
    await change(noticeId,'submit',off);
    await deny(change(noticeId,'submit',off,{body:'Changed message.'}),'40001');
    assert.equal((await approvals(off)).requests[0].status,'pending');
    assert.equal((await approvals({user:otherOffice,member:'otherOffice',role:'Front office'})).requests.length,0);
    assert.equal((await approvals(restricted)).canReview,false);
    assert.equal((await approvals(restricted)).requests.length,0);
    assert.equal((await approvals(reviewer)).requests[0].canDecide,true);
    assert.ok(!(await ids(linkIds.kai,guardian,email,2)).includes(noticeId));
    assert.ok(!(await read({revision:2})).notices.some(notice=>notice.id===noticeId));
    await deny(change(noticeId,'approve',off),'42501');
    await deny(change(noticeId,'approve',restricted),'42501');
    await deny(change(noticeId,'approve',{workspace:otherSchool,user:otherDirector,revision:1}),'42501');
    await change(noticeId,'approve',reviewer,{title:'Do not publish this text',body:'Forged content.'});
    await change(noticeId,'approve',reviewer);
    const receivedNotice=(await day(linkIds.kai,guardian,email,2)).notices.find(notice=>notice.id===noticeId);
    assert.equal(receivedNotice.title,'Whole school circular');
    assert.equal(receivedNotice.body,'Exact text for parents and students.');
    assert.ok((await ids(studentLink,studentUser,studentEmail,2)).includes(noticeId));
    assert.equal((await approvals(off,'history')).requests[0].reviewerRole,'Principal');
    assert.equal((await approvals(off,'history')).requests[0].status,'published');
    assert.equal((await approvals(off)).requests.length,0);
    await deny(change(noticeId,'decline',undefined,{note:'Already approved.'}),'40001');

    await change(directorDraft,'submit');
    assert.equal((await approvals()).requests[0].canDecide,false);
    await deny(change(directorDraft,'approve'),'42501');
    await change(directorDraft,'approve',reviewer);
    await change(declined,'submit',off);
    await deny(change(declined,'decline',undefined,{note:'No'}),'22023');
    await change(declined,'decline',undefined,{note:'Please verify the dates.'});
    assert.equal((await approvals(off,'history')).requests[0].decisionNote,'Please verify the dates.');
    assert.ok(!(await ids(linkIds.kai,guardian,email,2)).includes(declined));
    await deny(change(declined,'approve',reviewer),'40001');

    await db.exec('reset role');
    const singleCampus={...config,campuses:[config.campuses[0]],classes:[config.classes[0]],students:[config.students[0]]};
    await db.query("update public.academyos_workspaces set configuration=$2,revision=2 where id=$1",[otherSchool,singleCampus]);
    await db.exec('set role service_role');
    const foreignScope={workspace:otherSchool,user:otherDirector,revision:2};
    await deny(publish(bypass,'campus','north',foreignScope),'22023');
    await deny(publish(bypass,'grade','6',foreignScope),'22023');
    await deny(publish(bypass,'section','north-a',foreignScope),'22023');
    assert.ok(!(await read(foreignScope)).notices.some(notice=>notice.id===bypass));
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(approvals(),'42501');
      await deny(change(bypass,'submit',off),'42501');
      await deny(db.query('select * from public.academyos_family_notice_approvals'),'42501');
    }
    console.log('Whole-school review, exact approved content, scope and self-approval checks, broad-audience bypass prevention and history passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203100000_family_notice_archive.sql','utf8'));
    await db.query("update public.academyos_family_notices set title='First Circular',body='Term ONE schedule, 100% confirmed.',published_at='2000-01-10T11:00:00Z' where id=$1",[schoolwide]);
    await db.query("update public.academyos_family_notices set title='Robotics showcase',body='Team practice in the library.' where id=$1",[groupNotice]);
    await db.query("update public.academyos_family_notices set title='Section trip details' where id=$1",[section]);
    await db.query("update public.academyos_family_notices set published_at='2026-11-30T07:45:00Z' where id between $1 and $2",[uuid(400),uuid(421)]);
    await db.exec('set role service_role');

    const familyArchive=(link,{user=guardian,mail=email,revision=2,query='',page=0}={})=>
      rpc('family_notice_archive',[link,user,mail,revision,query,page]);
    const directorArchive=({query='',status='all',page=0,revision=2,...scope}={})=>
      rpc('read_family_notice_archive',[...staff({revision,...scope}),query,status,page]);
    const noticeIds=page=>page.notices.map(notice=>notice.id);

    // Older results are searchable by either field, independent of today's feed limit.
    assert.ok(!(await ids(linkIds.asha,guardian,email,2)).includes(schoolwide));
    const oldNotice=(await familyArchive(linkIds.asha,{query:'  FIRST Circular '})).notices[0];
    assert.equal(oldNotice.id,schoolwide);
    assert.equal(oldNotice.readAt,null);
    assert.deepEqual(noticeIds(await familyArchive(linkIds.asha,{query:'term one schedule'})),[schoolwide]);
    assert.deepEqual(noticeIds(await familyArchive(linkIds.asha,{query:'%'})),[schoolwide]);
    assert.deepEqual(noticeIds(await familyArchive(linkIds.asha,{query:'_'})),[]);
    const familyFirst=await familyArchive(linkIds.asha);
    const familyNext=await familyArchive(linkIds.asha,{page:1});
    assert.equal(familyFirst.notices.length,20);
    assert.equal(familyFirst.hasMore,true);
    assert.equal(familyNext.hasMore,false);
    assert.ok(noticeIds(familyNext).includes(schoolwide));
    assert.equal(new Set([...noticeIds(familyFirst),...noticeIds(familyNext)]).size,26);
    assert.ok(noticeIds(familyFirst).indexOf(uuid(421))<noticeIds(familyFirst).indexOf(uuid(420)));

    // Snapshotted recipients, current link, and withdrawal all apply to archive results.
    const ninaArchive=await familyArchive(studentLink,{user:studentUser,mail:studentEmail,query:'library'});
    assert.deepEqual(noticeIds(ninaArchive),[groupNotice]);
    assert.equal(ninaArchive.notices[0].acknowledgedAt,studentReceipt.acknowledgedAt);
    assert.deepEqual(noticeIds(await familyArchive(linkIds.kai,{query:'library'})),[]);
    assert.deepEqual(noticeIds(await familyArchive(studentLink,{user:studentUser,mail:studentEmail,query:'Section trip'})),[]);
    assert.ok(!(await directorArchive()).notices.some(notice=>notice.id===declined));
    assert.equal(await familyArchive(linkIds.nina),null);
    assert.equal(await familyArchive(studentLink),null);
    assert.equal(await familyArchive(studentLink,{user:studentUser,mail:studentEmail,revision:1}),null);
    assert.equal(await familyArchive(linkIds.kai,{mail:'wrong@test.example'}),null);
    assert.equal(await familyArchive(pendingLink,{mail:'pending@test.example'}),null);
    assert.deepEqual(noticeIds(await familyArchive(foreignLink)),[foreign]);
    await deny(familyArchive(linkIds.kai,{page:10001}),'22023');

    const historical=(await directorArchive({query:'FIRST CIRCULAR'})).notices[0];
    assert.equal(historical.withdrawnAt,null);
    assert.equal(historical.readCount,27);
    assert.equal(historical.acknowledgedCount,0);
    await record(schoolwide,linkIds.asha,{action:'acknowledge',revision:2});
    const reread=(await directorArchive({query:'100%'})).notices[0];
    assert.equal(reread.readCount,28);
    assert.equal(reread.acknowledgedCount,1);
    const removed=(await directorArchive({query:'section trip',status:'withdrawn'})).notices[0];
    assert.equal(removed.id,section);
    assert.ok(Date.parse(removed.withdrawnAt)>=Date.parse(removed.publishedAt));
    assert.equal(removed.readCount,1);
    assert.equal(removed.acknowledgedCount,0);
    assert.deepEqual(noticeIds(await directorArchive({query:'section trip',status:'published'})),[]);
    assert.equal((await directorArchive({query:'robotics showcase'})).notices[0].acknowledgedCount,2);
    assert.ok((await directorArchive({page:1})).notices.some(notice=>notice.id===schoolwide));
    assert.ok((await directorArchive()).audiences.some(audience=>audience.kind==='school'));
    assert.deepEqual(noticeIds(await directorArchive(foreignScope)),[foreign]);
    await deny(directorArchive({user:teacher,member:'teacher'}),'42501');
    await deny(directorArchive({status:'draft'}),'22023');
    await deny(directorArchive({query:'x'.repeat(121)}),'22023');
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(familyArchive(linkIds.kai),'42501');
      await deny(directorArchive(),'42501');
    }
    console.log('Family notice archive, literal search, pagination, recipient isolation and historical Director receipt counts passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203110000_department_notices.sql','utf8'));
    const deptNotice=uuid(900),newDeptNotice=uuid(901),emptyDeptNotice=uuid(902),neverJoined=uuid(903);
    const deptConfig={
      ...updated,departments:[...updated.departments,{id:'academic',name:'Academics'},{id:'ops',name:'Operations'},{id:'empty',name:'Empty department'}],
      members:updated.members.map(member=>({...member,
        departmentId:['teacher','office','owner'].includes(member.id)?'academic':member.id==='otherOffice'?'ops':undefined,
      })).concat({id:'pending-staff',name:'Pending teammate',email:'pending-staff@example.test',role:'Teacher',departmentId:'academic',status:'Invited'}),
    };
    await db.query('insert into auth.users values($1)',[neverJoined]);
    await db.query("insert into public.academyos_invitations values($1,$2,'pending-staff','pending-staff@example.test','pending')",[school,neverJoined]);
    await db.query('update public.academyos_workspaces set configuration=$2,revision=3 where id=$1',[school,deptConfig]);
    await db.exec('set role service_role');

    const publishDept=(id,department='academic',options={},title='Staff moderation schedule')=>
      rpc('publish_department_notice',[...staff({revision:3,...options}),id,title,'Review the moderation procedure.',department]);
    const inbox=(options={},page=0)=>rpc('read_department_notices',[...staff({revision:3,...options}),page]);
    const response=(id,action,options={})=>rpc('record_department_notice_receipt',[...staff({revision:3,...options}),id,action]);
    const teaching={user:teacher,member:'teacher'};
    const frontOffice={user:office,member:'office'};
    const operations={user:otherOffice,member:'otherOffice'};
    const adminDirector={user:owner,member:'owner'};
    const pendingStaff={user:neverJoined,member:'pending-staff'};
    assert.ok((await directorArchive({revision:3})).audiences.some(a=>a.kind==='department'&&a.key==='academic'&&a.label==='Academics'));
    await deny(publishDept(deptNotice,'academic',teaching),'42501');
    await deny(publishDept(deptNotice,'academic',foreignScope),'22023');
    await deny(publishDept(emptyDeptNotice,'empty'),'22023');
    assert.equal((await directorArchive({query:'Staff moderation',revision:3})).notices.length,0);
    await publishDept(deptNotice);
    await publishDept(deptNotice);
    await deny(publishDept(deptNotice,'academic',{},'Changed title'),'40001');
    await deny(db.query('select * from public.academyos_department_notice_recipients'),'42501');
    assert.deepEqual(noticeIds(await inbox(teaching)),[deptNotice]);
    assert.deepEqual(noticeIds(await inbox(frontOffice)),[deptNotice]);
    assert.deepEqual(noticeIds(await inbox(adminDirector)),[deptNotice]);
    assert.deepEqual(noticeIds(await inbox(operations)),[]);
    assert.deepEqual(noticeIds(await inbox(pendingStaff)),[]);
    assert.deepEqual(noticeIds(await inbox(foreignScope)),[]);
    assert.deepEqual(noticeIds(await familyArchive(studentLink,{user:studentUser,mail:studentEmail,revision:3,query:'moderation'})),[]);
    assert.ok(!(await ids(linkIds.kai,guardian,email,3)).includes(deptNotice));
    await deny(record(deptNotice,linkIds.kai,{revision:3}),'42501');
    await deny(response(deptNotice,'read',operations),'42501');
    await deny(response(deptNotice,'acknowledge',foreignScope),'42501');
    await deny(response(schoolwide,'read',teaching),'42501');
    await deny(response(deptNotice,'read',{user:teacher,member:'office'}),'42501');
    const staffRead=await response(deptNotice,'read',teaching);
    assert.ok(staffRead.readAt);
    assert.equal(staffRead.acknowledgedAt,null);
    const staffAck=await response(deptNotice,'acknowledge',frontOffice);
    assert.equal(staffAck.acknowledgedAt,staffAck.readAt);
    assert.deepEqual(await response(deptNotice,'acknowledge',frontOffice),staffAck);
    assert.equal((await inbox(frontOffice)).notices[0].acknowledgedAt,staffAck.acknowledgedAt);
    const directorEntry=(await directorArchive({query:'Staff moderation',revision:3})).notices[0];
    assert.equal(directorEntry.audienceLabel,'Department: Academics');
    assert.equal(directorEntry.readCount,2);
    assert.equal(directorEntry.acknowledgedCount,1);
    const directorReport=await report(deptNotice,{revision:3});
    assert.equal(directorReport.readCount,2);
    assert.equal(directorReport.acknowledgedCount,1);
    assert.deepEqual(directorReport.receipts.find(row=>row.memberId==='office'),{
      ...staffAck,memberId:'office',role:'staff',staffName:'Front Office team',email:'office@test.example',
    });
    assert.equal((await report(schoolwide,{revision:3})).readCount,28);

    await db.exec('reset role');
    const changedDepartments={...deptConfig,members:deptConfig.members.map(member=>member.id==='teacher'?{...member,departmentId:'ops'}:
      member.id==='otherOffice'?{...member,departmentId:'academic'}:member)};
    await db.query('update public.academyos_workspaces set configuration=$2,revision=4 where id=$1',[school,changedDepartments]);
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and member_id='office'",[school]);
    await db.exec('set role service_role');
    const newScope=options=>({...options,revision:4});
    assert.deepEqual(noticeIds(await inbox(newScope(teaching))),[]);
    assert.deepEqual(noticeIds(await inbox(newScope(operations))),[]);
    await deny(inbox(newScope(frontOffice)),'42501');
    await deny(response(deptNotice,'acknowledge',newScope(teaching)),'42501');
    await publishDept(deptNotice,'academic',newScope({}));
    assert.deepEqual(noticeIds(await inbox(newScope(operations))),[]);
    await publishDept(newDeptNotice,'academic',newScope({}),'New staff notice');
    assert.deepEqual(noticeIds(await inbox(newScope(operations))),[newDeptNotice]);
    await withdraw(deptNotice,newScope({}));
    assert.deepEqual(noticeIds(await inbox(newScope(adminDirector))),[newDeptNotice]);
    await deny(response(deptNotice,'read',newScope(adminDirector)),'42501');
    const pulled=(await directorArchive({query:'Staff moderation',status:'withdrawn',revision:4})).notices[0];
    assert.equal(pulled.id,deptNotice);
    assert.equal(pulled.readCount,2);
    assert.equal(pulled.acknowledgedCount,1);
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(inbox(newScope(operations)),'42501');
      await deny(response(newDeptNotice,'read',newScope(operations)),'42501');
      await deny(publishDept(emptyDeptNotice),'42501');
      await deny(db.query('select * from public.academyos_department_notice_recipients'),'42501');
    }
    console.log('Department-only delivery, saved recipients, revocation and reassignment, receipt isolation and archive counts passed.');



  } finally {
    await db.close();
  }
}

test().catch(error=>{console.error(error);process.exitCode=1});
