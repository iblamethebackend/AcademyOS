// Run from the desktop directory with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const migration = name => fs.readFileSync('supabase/migrations/'+name,'utf8');
const key = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const school = key(1), otherSchool = key(2), admin = key(3);
const people = {
  teacher:{actor:key(4),role:'Teacher'}, secondTeacher:{actor:key(5),role:'Teacher'},
  north:{actor:key(6),role:'Counsellor'}, alternate:{actor:key(7),role:'Counsellor'},
  south:{actor:key(8),role:'Counsellor'}, director:{actor:key(9),role:'Director'},
  wellbeing:{actor:key(10),role:'Health & wellbeing'},
  extra:{actor:key(11),role:'School leader'},
};
const configuration = {
  school:{timezone:'Asia/Kolkata'},
  members:Object.entries(people).map(([id,{role}])=>({id,role,name:'Fixture '+id,email:id.toLowerCase()+'@example.test',status:'Active'})),
  campuses:[
    {id:'north-campus',staffIds:['north','alternate','teacher','wellbeing','extra']},
    {id:'south-campus',staffIds:['south','director']},
  ],
  classes:[
    {id:'red',campusId:'north-campus',classTeacherId:'teacher',subjectTeachers:[{memberId:'secondTeacher'}],studentIds:['ami','sam']},
    {id:'blue',campusId:'south-campus',classTeacherId:'secondTeacher',studentIds:['lee']},
  ],
  students:['ami','sam','lee'].map(id=>({id,name:'Student '+id,admissionNo:id.toUpperCase()})),
  roleAssignments:[{memberId:'extra',userId:people.extra.actor,roles:['Counsellor']}],
};
const deny = (run,code='42501') => assert.rejects(run,error=>error.code===code);
function definition(file,name) {
  const source = migration(file), start = source.indexOf('create function public.'+name+'(');
  assert(start>=0,name);
  return source.slice(start,source.indexOf('$$;',start)+3);
}

async function main() {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;"
      +"create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);"
      +"create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);");
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_campuses'));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    await db.exec(migration('20261201180000_counselling_sessions_referrals.sql'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,admin,configuration]);
    for (const person of configuration.members) {
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,otherSchool,person.id,people[person.id].actor,person.email]);
    }
    const [dates] = (await db.query("select ((now() at time zone 'Asia/Kolkata')::date)::text today, "
      +"((now() at time zone 'Asia/Kolkata')::date+1)::text tomorrow")).rows;

    const rpc = async (name,member,args,{workspace=school,revision=1,actor=people[member]?.actor}={})=>{
      const parameters = [workspace,revision,actor,member,...args];
      const {rows} = await db.query('select public.academyos_'+name+'('
        +parameters.map((_,i)=>'$'+(i+1)).join(',')+') as result',parameters);
      return rows[0].result;
    };
    const dashboard = (member,view,options) => rpc('read_counselling_dashboard',member,[view,0],options);
    const detail = (member,kind,id,options) => rpc('read_counselling_record',member,[kind,id],options);
    const statuses = (member,student=null,classId=null) => rpc('read_teacher_referrals',member,[classId,student,0]);
    const refer = (id,teacher='teacher',student='ami',classId='red',recipient='north') =>
      rpc('submit_counselling_referral',teacher,[id,classId,student,recipient,'Private referral concern']);
    const change = (member,id,action,values={}) => rpc('change_counselling_record',member,[id,action,values]);
    const [referral,repeatReferral,session,tomorrowSession] = [20,21,22,23].map(key);
    assert.deepEqual((await dashboard('north','today')).counts,{today:0,followups:0,referrals:0});
    assert.deepEqual((await statuses('teacher','ami','red')).counsellors.map(row=>row.id),['alternate','extra','north']);
    await deny(()=>statuses('teacher','lee','blue'));
    await deny(()=>refer(key(30),'teacher','lee','red'));
    await deny(()=>refer(key(31),'teacher','ami','red','south'),'22023');
    await deny(()=>refer(key(32),'teacher','ami','red','wellbeing'),'22023');
    await refer(referral);
    await refer(referral);
    await refer(repeatReferral,'secondTeacher','ami','red','alternate');
    const original = await statuses('teacher');
    assert.equal(original.records.length,1);
    assert.deepEqual(Object.keys(original.records[0]).sort(),['createdAt','id','status','studentName']);
    assert.equal((await statuses('secondTeacher')).records[0].id,repeatReferral);
    assert.equal((await dashboard('alternate','referrals')).records.length,0);
    assert.equal((await dashboard('north','referrals')).counts.referrals,2);
    assert.equal((await dashboard('north','referrals')).records.some(row=>'reason' in row),false);
    assert.equal((await detail('north','referral',referral)).reason,'Private referral concern');

    for (const member of ['alternate','south','teacher','director','wellbeing','extra']) {
      await deny(()=>detail(member,'referral',referral));
    }
    await deny(()=>detail('north','referral',referral,{workspace:otherSchool}));
    await deny(()=>detail('north','referral',referral,{actor:people.alternate.actor}));
    await deny(()=>dashboard('north','today',{revision:0}),'40001');
    await deny(()=>change('alternate',referral,'accept_referral'),'40001');
    await change('north',referral,'accept_referral');
    assert.equal((await statuses('teacher')).records[0].status,'accepted');
    await change('north',referral,'close_referral');
    assert.equal((await statuses('teacher')).records[0].status,'closed');
    assert.deepEqual((await dashboard('north','caseload')).records,
      [{id:'ami',studentName:'Student ami',campusId:'north-campus',reference:'AMI'}]);
    await deny(()=>change('alternate',session,'schedule',{studentId:'ami',sessionOn:dates.today,startsAt:'10:00'}),'40001');
    await change('north',session,'schedule',{studentId:'ami',sessionOn:dates.today,startsAt:'10:00'});
    await change('north',session,'schedule',{studentId:'ami',sessionOn:dates.today,startsAt:'10:00'});
    await change('north',tomorrowSession,'schedule',{studentId:'ami',sessionOn:dates.tomorrow,startsAt:'09:00'});
    assert.equal((await dashboard('north','today')).counts.today,1);
    assert.equal((await dashboard('north','upcoming')).records[0].id,tomorrowSession);
    await deny(()=>change('north',tomorrowSession,'complete',{revision:1,notes:'Future notes'}),'40001');
    await change('north',tomorrowSession,'cancel',{revision:1});
    assert.equal((await dashboard('north','upcoming')).records.length,0);
    assert.equal((await dashboard('north','past')).records[0].status,'cancelled');

    await change('north',session,'complete',{revision:1,notes:'Private session notes',followUpOn:dates.tomorrow});
    assert.equal((await detail('north','session',session)).notes,'Private session notes');
    const pending = await dashboard('north','followups');
    assert.equal(pending.counts.followups,1);
    assert.equal(pending.records[0].id,session);
    assert.equal('notes' in pending.records[0],false);
    await deny(()=>detail('teacher','session',session));
    await deny(()=>detail('alternate','session',session));
    await deny(()=>change('north',session,'finish_followup',{revision:1}),'40001');
    await change('north',session,'finish_followup',{revision:2});
    assert.equal((await dashboard('north','followups')).counts.followups,0);

    // Revoking the actor's current campus or relinking the staff record removes access to the case.
    const withoutCampus = structuredClone(configuration);
    withoutCampus.campuses[0].staffIds = withoutCampus.campuses[0].staffIds.filter(id=>id!=='north');
    withoutCampus.classes[0].classTeacherId = 'secondTeacher';
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,withoutCampus]);
    assert.equal((await dashboard('north','today')).counts.today,0);
    await deny(()=>detail('north','session',session));
    assert.deepEqual((await statuses('teacher')).records,[]);
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,configuration]);
    await db.query("update public.academyos_invitations set user_id=$2 where workspace_id=$1 and member_id='north'",[school,key(33)]);
    await deny(()=>detail('north','session',session,{actor:key(33)}));
    await deny(()=>detail('north','session',session));
    await deny(()=>refer(key(34),'teacher','ami','red','alternate'),'40001');
    await db.query("update public.academyos_invitations set user_id=$2 where workspace_id=$1 and member_id='north'",[school,people.north.actor]);

    const audit = (await db.query('select purpose,disclosed from public.academyos_counselling_audit')).rows;
    assert(audit.some(row=>row.purpose==='read.session' && row.disclosed[0]===session));
    assert(audit.some(row=>row.purpose==='read.referral' && row.disclosed[0]===referral));
    assert(audit.some(row=>row.purpose==='dashboard.followups' && row.disclosed.rows.includes(session)));
    assert(audit.some(row=>row.purpose==='teacher.status' && row.disclosed.rows.includes(referral)));
    assert(!JSON.stringify(audit).includes('Private'));
    assert.equal(audit.filter(row=>row.purpose==='referral.sent').length,2);
    assert.equal(audit.filter(row=>row.purpose==='change.schedule').length,2);
    await db.exec('create function suppress_counselling_audit() returns trigger language plpgsql as $$begin return null; end$$;'
      +'create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
    await deny(()=>detail('north','session',session),'55000');
    await deny(()=>dashboard('north','today'),'55000');
    await deny(()=>statuses('teacher'),'55000');
    await deny(()=>refer(key(35),'teacher','sam','red','alternate'),'55000');
    assert.equal((await db.query("select 1 from public.academyos_counselling_cases where student_id='sam'")).rows.length,0);

    await db.exec('set role authenticated');
    await deny(()=>db.query('select * from public.academyos_counselling_sessions'));
    await deny(()=>dashboard('north','today'));
    await db.exec('reset role; set role service_role');
    await deny(()=>db.query('select * from public.academyos_counselling_referrals'));
    await deny(()=>db.query('select * from public.academyos_counselling_audit'));
    await deny(()=>db.query('select public.academyos_counselling_log($1,$2,$3,$4,$5)',[school,people.north.actor,'north','private','[]']));
    await deny(()=>detail('north','session',session),'55000');
    await db.exec('reset role');

    console.log('PASS Counselling lifecycle, teacher status projection, caseload and campus isolation, audit enforcement, and role permissions.');
    await db.exec('drop trigger blocking_audit on public.academyos_counselling_audit');
    await checkCareerGuidance(db,rpc,refer,dates);
    await db.exec('drop trigger blocking_audit on public.academyos_counselling_audit');
    await checkSafeguarding(db,rpc);
    await db.exec('drop trigger blocking_audit on public.academyos_counselling_audit');
    await checkWellbeing(db,rpc);
    await db.exec('drop trigger blocking_audit on public.academyos_counselling_audit');
    await checkParentSummaries(db,rpc);
    await db.exec('drop trigger blocking_audit on public.academyos_counselling_audit');
    await checkLeadershipTrends(db,rpc);
  } finally {
    await db.close();
  }
}

async function checkCareerGuidance(db,rpc,refer,dates) {
  await db.exec(migration('20261201190000_counselling_career_guidance.sql'));
  const setup = structuredClone(configuration);
  setup.campuses[0].name = 'North Campus';
  setup.classes[0].grade = 'Grade 9';
  setup.classes[0].section = 'A';
  setup.classes[0].studentIds.push('peer');
  setup.students.push({id:'peer',name:'Student peer'});
  setup.classes[1].grade = 'Class X';
  for (const [id,grade] of [['lower','Grade 8'],['senior','Std. XI'],['final','12']]) {
    setup.students.push({id,name:'Student '+id});
    setup.classes.push({id,grade,campusId:'north-campus',classTeacherId:'teacher',studentIds:[id]});
  }
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);
  await refer(key(40),'teacher','sam','red','alternate');
  await refer(key(41),'teacher','lower','lower');
  await refer(key(42),'teacher','senior','senior');
  await refer(key(43),'teacher','final','final');
  await refer(key(44),'secondTeacher','lee','blue','south');
  await refer(key(45),'teacher','peer','red');

  const read = (member,view,classId=null,id=null,options) => rpc('read_career_guidance',member,[view,classId,id,0],options);
  const schedule = (id,students,options={}) => rpc('change_career_guidance',options.member??'north',
    ['schedule',id,options.classId??'red','Subject choices',options.day??dates.tomorrow,options.time??'10:00',students]);
  const cancel = (id,member='north') => rpc('change_career_guidance',member,['cancel',id,null,null,null,null,null]);
  const [first,second,sameCampus] = [50,51,52].map(key);
  const {records:classes} = await read('north','classes');
  assert.deepEqual(classes.map(row=>row.id),['red','senior','final']);
  assert.deepEqual(classes[0],{id:'red',name:'Class 9 A',campusName:'North Campus'});
  assert.equal((await read('south','classes')).records[0].name,'Class 10');
  const northStudents = [{id:'ami',name:'Student ami',reference:'AMI'},{id:'peer',name:'Student peer',reference:null}];
  assert.deepEqual((await read('north','students','red')).records,northStudents);
  await deny(()=>read('north','students','blue'));
  await deny(()=>read('north','students','lower'));
  await deny(()=>read('teacher','classes'));
  await deny(()=>read('director','upcoming'));
  await deny(()=>read('north','classes',null,null,{revision:0}),'40001');

  await deny(()=>schedule(key(53),['ami','sam']));
  await deny(()=>schedule(key(54),['lee'],{classId:'blue'}));
  await deny(()=>schedule(key(55),['lower'],{classId:'lower'}));
  await deny(()=>schedule(key(56),[]),'22023');
  const [past] = (await db.query("select ((now() at time zone 'Asia/Kolkata')::date - 1)::text as date")).rows;
  await deny(()=>schedule(key(57),['ami'],{day:past.date}),'22023');

  await schedule(second,['ami','peer']);
  await schedule(first,['ami'],{day:dates.today,time:'09:00'});
  await schedule(second,['peer','ami','ami']);
  await schedule(sameCampus,['sam'],{member:'alternate'});
  const upcoming = await read('north','upcoming');
  assert.deepEqual(upcoming.records.map(row=>row.id),[first,second]);
  assert.deepEqual(upcoming.records.map(row=>row.participants),[1,2]);
  assert(!('studentIds' in upcoming.records[0]) && !JSON.stringify(upcoming).includes('Student ami'));
  assert.equal((await read('alternate','upcoming')).records.length,1);
  assert.deepEqual((await read('north','participants',null,second)).records,northStudents);
  await deny(()=>read('alternate','participants',null,second));
  await deny(()=>read('north','participants',null,second,{workspace:otherSchool}));
  await deny(()=>cancel(second,'alternate'),'40001');

  const former = structuredClone(setup);
  former.classes[0].studentIds = ['sam','peer'];
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,former]);
  assert.deepEqual((await read('north','participants',null,second)).records,[northStudents[1]]);
  assert.deepEqual((await read('north','upcoming')).records.map(row=>[row.id,row.participants]),[[second,1]]);
  former.classes[0].studentIds = ['sam'];
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,former]);
  assert.deepEqual((await read('north','upcoming')).records,[]);
  await deny(()=>read('north','participants',null,second));
  await deny(()=>cancel(second),'40001');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  await cancel(first);
  assert.deepEqual((await read('north','upcoming')).records.map(row=>row.id),[second]);
  await deny(()=>read('north','participants',null,first));
  const audit = (await db.query("select purpose,disclosed from public.academyos_counselling_audit where purpose like 'career_guidance.%'")).rows;
  assert(audit.some(row=>row.purpose==='career_guidance.classes' && row.disclosed.rows.includes('final')));
  assert(audit.some(row=>row.purpose==='career_guidance.students' && row.disclosed.class==='red' && row.disclosed.rows[0]==='ami'));
  assert(audit.some(row=>row.purpose==='career_guidance.upcoming' && row.disclosed.rows.includes(second)));
  assert(audit.some(row=>row.purpose==='career_guidance.participants' && row.disclosed.session===second && row.disclosed.rows[0]==='ami'));
  assert(!JSON.stringify(audit).includes('Subject choices'));
  assert.equal(audit.filter(row=>row.purpose==='career_guidance.schedule').length,3);

  await db.exec('create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
  for(const [view,classId,id] of [['upcoming'],['classes'],['students','red'],['participants',null,second]]) {
    await deny(()=>read('north',view,classId,id),'55000');
  }
  await deny(()=>schedule(key(58),['ami']),'55000');
  assert.equal((await db.query('select count(*)::int as total from public.academyos_career_guidance_sessions')).rows[0].total,3);
  await db.exec('set role authenticated');
  await deny(()=>read('north','upcoming'));
  await db.exec('reset role; set role service_role');
  await deny(()=>db.query('select * from public.academyos_career_guidance_sessions'));
  await deny(()=>read('north','parts',null,null),'22023');
  await db.exec('reset role');
  console.log('PASS career guidance grade and caseload scope, private roster, scheduling and cancellation, and fail-closed auditing.');
}

async function checkSafeguarding(db,rpc) {
  await db.exec(migration('20261201200000_counselling_safeguarding_escalations.sql'));
  const setup = structuredClone(configuration);
  for (const [member,campus] of [['extra',0],['director',1],['wellbeing',0],['north',0]]) {
    setup.roleAssignments = setup.roleAssignments.filter(role=>role.memberId!==member);
    setup.roleAssignments.push({memberId:member,userId:people[member].actor,roles:['Safeguarding Lead']});
    if(!setup.campuses[campus].staffIds.includes(member)) setup.campuses[campus].staffIds.push(member);
  }
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  const caseId=key(70), otherCase=key(71), why='Review immediate safety and coordinate support.';
  const text='Restricted case details for designated lead.';
  const role='Safeguarding Lead';
  const leads = (member,student) => rpc('list_safeguarding_leads',member,[student]);
  const list = (member,as=role,options) => rpc('list_safeguarding',member,[as,0],options);
  const read = (member,as,id=caseId,reason=null,options) => rpc('read_safeguarding',member,[as,id,reason],options);
  const create = (id,student='ami',lead='extra',member='north',urgency='urgent') =>
    rpc('change_safeguarding',member,['Counsellor','escalate',id,student,lead,urgency,text]);
  const update = (member,action,id=caseId) =>
    rpc('change_safeguarding',member,[role,action,id,null,null,null,null]);

  assert.deepEqual((await leads('north','ami')).map(lead=>lead.id),['extra','wellbeing']);
  await deny(()=>leads('alternate','ami'));
  await deny(()=>create(key(72),'ami','director'),'22023');
  await deny(()=>create(key(73),'ami','north'),'22023');
  await deny(()=>create(key(74),'sam','extra'));
  await deny(()=>create(key(75),'ami','extra','north','invalid'),'22023');
  await create(caseId);
  await create(caseId);
  await create(otherCase,'ami','extra','north','standard');
  const counsellorInbox=(await list('north','Counsellor')).records;
  assert.deepEqual(counsellorInbox.map(row=>row.id),[caseId,otherCase]);
  assert.equal(counsellorInbox[0].studentName,'Student ami');
  assert.equal('details' in counsellorInbox[0],false);
  const leadInbox=(await list('extra')).records;
  assert.deepEqual(Object.keys(leadInbox[0]).sort(),['createdAt','id','status','urgency']);
  assert.deepEqual((await list('wellbeing')).records,[]);
  assert.deepEqual((await list('director')).records,[]);
  await deny(()=>list('teacher'));
  assert.equal((await read('north','Counsellor')).details,text);
  await deny(()=>read('alternate','Counsellor'));
  await deny(()=>read('north',role,caseId,why));
  await deny(()=>read('extra',role,caseId,null),'22023');
  await deny(()=>read('extra',role,caseId,'  short  '),'22023');
  await deny(()=>read('wellbeing',role,caseId,why));
  await deny(()=>read('extra',role,caseId,why,{workspace:otherSchool}));
  await deny(()=>read('extra',role,caseId,why,{revision:0}),'40001');
  const opened=await read('extra',role,caseId,'  '+why+'  ');
  assert.equal(opened.studentName,'Student ami');
  assert.equal(opened.details,text);
  assert(!('notes' in opened)&&!('studentId' in opened));
  await read('extra',role,caseId,why);
  await deny(()=>read('extra',role,caseId,null),'22023');

  await deny(()=>update('wellbeing','acknowledge'));
  await deny(()=>update('extra','resolve'),'40001');
  await update('extra','acknowledge');
  await update('extra','acknowledge');
  assert.equal((await list('north','Counsellor')).records[0].status,'acknowledged');
  await update('extra','resolve');
  assert.deepEqual((await list('extra')).records.map(row=>row.status),['new','resolved']);

  const revoked=structuredClone(setup);
  revoked.roleAssignments=revoked.roleAssignments.filter(assignment=>assignment.memberId!=='extra');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,revoked]);
  await deny(()=>read('extra',role,caseId,why));
  await deny(()=>list('extra'));
  const removed=structuredClone(setup);
  removed.campuses[0].staffIds=removed.campuses[0].staffIds.filter(id=>id!=='extra');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,removed]);
  assert.deepEqual((await list('extra')).records,[]);
  await deny(()=>read('extra',role,caseId,why));
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  const moved=structuredClone(setup);
  moved.classes[0].studentIds=moved.classes[0].studentIds.filter(id=>id!=='ami');
  moved.classes[1].studentIds.push('ami');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,moved]);
  assert.deepEqual((await list('extra')).records,[]);
  await deny(()=>read('extra',role,caseId,why));
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  const audit=(await db.query("select actor_id,purpose,disclosed,accessed_at from public.academyos_counselling_audit where purpose like 'safeguarding.%'")).rows;
  for(const purpose of ['recipients','inbox','detail','acknowledge','resolve']) {
    assert(audit.some(entry=>entry.purpose==='safeguarding.'+purpose),purpose);
  }
  const emergency=audit.filter(entry=>entry.purpose==='safeguarding.break_glass');
  assert.equal(emergency.length,2);
  assert(emergency.every(entry=>entry.actor_id===people.extra.actor && entry.disclosed.reason===why &&
    entry.disclosed.escalationId===caseId && entry.accessed_at));
  assert.equal(audit.filter(entry=>entry.purpose==='safeguarding.escalate').length,2);
  assert(!JSON.stringify(audit).includes(text));

  await db.exec('create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
  await deny(()=>list('extra'),'55000');
  await deny(()=>leads('north','ami'),'55000');
  await deny(()=>read('north','Counsellor'),'55000');
  await deny(()=>read('extra',role,caseId,why),'55000');
  await deny(()=>create(key(76)),'55000');
  await deny(()=>update('extra','acknowledge',otherCase),'55000');
  const stored=(await db.query('select status from public.academyos_safeguarding_escalations order by status')).rows;
  assert.deepEqual(stored.map(row=>row.status),['new','resolved']);
  await db.exec('set role authenticated');
  await deny(()=>db.query('select * from public.academyos_safeguarding_escalations'));
  await deny(()=>list('extra'));
  await db.exec('reset role; set role service_role');
  await deny(()=>db.query('select * from public.academyos_safeguarding_escalations'));
  await deny(()=>db.query('select * from public.academyos_counselling_audit'));
  await deny(()=>read('extra',role,caseId,why),'55000');
  await db.exec('reset role');
  console.log('PASS safeguarding caseload and recipient isolation, break-glass justification and audit, role revocation, and status transitions.');
}

async function checkWellbeing(db,rpc) {
  await db.exec('create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,role text,email text,user_id uuid,accepted_at timestamptz,revoked_at timestamptz)');
  await db.exec(migration('20261201210000_counselling_wellbeing_checkins.sql'));
  const setup=structuredClone(configuration);
  setup.brand={studentPortal:true,studentPortalMinGrade:8};
  for (const student of setup.students) student.grade='Grade 9';
  setup.students.push({id:'young',name:'Too young',grade:'Grade 7'});
  const students=['ami','w1','w2','w3','w4','w5','w6'];
  for (const id of students.slice(1)) {
    setup.students.push({id,name:'Fixture '+id,grade:'Class 9'});
    setup.classes[0].studentIds.push(id);
    await db.query('insert into public.academyos_counselling_cases(workspace_id,student_id,campus_id,counsellor_member_id,counsellor_actor_id) values($1,$2,$3,$4,$5)',
      [school,id,'north-campus',id==='w6'?'alternate':'north',id==='w6'?people.alternate.actor:people.north.actor]);
  }
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  const link=key(81),guardianLink=key(82),pendingLink=key(83),youngLink=key(84),otherLink=key(85);
  const actor=key(91),guardian=key(92),other=key(93);
  async function addLink(id,student,role,user,email,accepted=true) {
    await db.query('insert into public.academyos_family_links values($1,$2,$3,$4,$5,$6,case when $7 then now() end,null)',
      [id,school,student,role,email,user,accepted]);
  }
  await addLink(link,'ami','student',actor,'student@example.test');
  await addLink(guardianLink,'ami','guardian',guardian,'guardian@example.test');
  await addLink(pendingLink,'sam','student',actor,'student@example.test',false);
  await addLink(youngLink,'young','student',actor,'student@example.test');
  await addLink(otherLink,'w1','student',other,'other@example.test');
  const result = async (...args) => (await db.query('select public.academyos_student_wellbeing($1,$2,$3,$4,$5,$6) as result',args)).rows[0].result;
  const checkIn = (week=null,mood=null,work=null) => result(link,actor,'student@example.test',week,mood,work);
  const readTrends = (member='north',options) => rpc('wellbeing_trends',member,[],options);
  const receipt=await checkIn();
  assert.deepEqual(Object.keys(receipt).sort(),['submitted','weekOf']);
  assert.equal(receipt.submitted,false);
  await deny(()=>result(guardianLink,guardian,'guardian@example.test',receipt.weekOf,4,4));
  await deny(()=>result(link,guardian,'guardian@example.test',null,null,null));
  await deny(()=>result(link,actor,'different@example.test',null,null,null));
  await deny(()=>result(pendingLink,actor,'student@example.test',null,null,null));
  await deny(()=>result(youngLink,actor,'student@example.test',null,null,null));
  await deny(()=>checkIn(receipt.weekOf,9,4),'22023');
  const [dates]=(await db.query('select ($1::date-7)::text last,($1::date-14)::text earlier,($1::date-63)::text old',[receipt.weekOf])).rows;
  await deny(()=>checkIn(dates.last,4,4),'40001');

  const disabled=structuredClone(setup);
  disabled.brand.studentPortal=false;
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,disabled]);
  await deny(()=>checkIn());
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);
  assert.deepEqual(await checkIn(receipt.weekOf,3,4),{weekOf:receipt.weekOf,submitted:true});
  assert.equal((await checkIn(receipt.weekOf,5,1)).submitted,true);
  assert.equal((await checkIn()).submitted,true);
  const saved=(await db.query('select mood,schoolwork from public.academyos_wellbeing_checkins')).rows;
  assert.deepEqual(saved,[{mood:3,schoolwork:4}]);

  async function seed(ids,week,workspace=school) {
    for(const [i,id] of ids.entries()) {
      await db.query('insert into public.academyos_wellbeing_checkins values($1,$2,$3,$4,$5) on conflict do nothing',
        [workspace,id,week,i===0?1:4,i===0?1:5]);
    }
  }
  await seed(students.slice(0,5),dates.last);
  await seed(students.slice(0,4),dates.earlier);
  await seed(['w6'],dates.earlier);
  await seed(students.slice(0,5),dates.earlier,otherSchool);
  await seed(students.slice(0,5),dates.old);
  await seed(students.slice(0,5),receipt.weekOf);
  const trends=await readTrends();
  assert.equal(trends.weeks.length,8);
  assert.deepEqual(trends.weeks[0],{weekOf:dates.last,mood:3.5,schoolwork:4});
  assert.deepEqual(trends.weeks[1],{weekOf:dates.earlier,mood:null,schoolwork:null});
  assert(trends.weeks.slice(2).every(week=>week.mood===null&&week.schoolwork===null));
  assert((await readTrends('alternate')).weeks.every(week=>week.mood===null));
  assert((await readTrends('north',{workspace:otherSchool})).weeks.every(week=>week.mood===null));
  await deny(()=>readTrends('teacher'));
  await deny(()=>readTrends('director'));
  await deny(()=>readTrends('north',{revision:0}),'40001');
  const reassigned=structuredClone(setup);
  reassigned.classes[0].studentIds=reassigned.classes[0].studentIds.filter(id=>id!=='w4');
  reassigned.classes[1].studentIds.push('w4');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,reassigned]);
  assert.equal((await readTrends()).weeks[0].mood,null);
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);
  await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[link]);
  await deny(()=>checkIn());

  const audit=(await db.query("select actor_id,purpose,disclosed from public.academyos_counselling_audit where purpose like 'wellbeing.%'")).rows;
  assert(audit.some(row=>row.actor_id===actor && row.purpose==='wellbeing.student_receipt' && row.disclosed.weekOf===receipt.weekOf));
  assert(audit.some(row=>row.actor_id===people.north.actor && row.purpose==='wellbeing.trends' && row.disclosed.releasedWeeks.includes(dates.last)));
  assert(!JSON.stringify(audit).match(/mood|schoolwork|studentId/));
  await db.exec('create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
  await deny(()=>readTrends(),'55000');
  await deny(()=>result(otherLink,other,'other@example.test',null,null,null),'55000');
  const newLink=key(87);
  await addLink(newLink,'w5','student',other,'other@example.test');
  await deny(()=>result(newLink,other,'other@example.test',receipt.weekOf,2,2),'55000');
  assert.equal((await db.query('select 1 from public.academyos_wellbeing_checkins where student_id=$1 and week_of=$2',['w5',receipt.weekOf])).rows.length,0);
  await db.exec('set role authenticated');
  await deny(()=>readTrends());
  await deny(()=>result(otherLink,other,'other@example.test',null,null,null));
  await db.exec('reset role; set role service_role');
  await deny(()=>db.query('select * from public.academyos_wellbeing_checkins'));
  await db.exec('reset role');
  console.log('PASS student-only check-ins, immutable weekly submissions, aggregate suppression and scoping, and audit enforcement.');
}

async function checkParentSummaries(db,rpc) {
  await db.exec(definition('20261130170000_medical_health_profiles.sql','academyos_health_profile_guardian_scope'));
  await db.exec(migration('20261201220000_counselling_parent_summaries.sql'));
  const setup=structuredClone(configuration);
  setup.brand={parentPortal:true,studentPortal:true};
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);
  const [selected,selectedTwo,unselected,studentLink,pending,otherChild,foreign]=[100,101,102,103,104,105,106].map(key);
  const [parent,parentTwo,replacement]=[110,111,112].map(key);
  const summary=key(115), second=key(116);
  const title='Support plan', body='Try a shorter homework routine this week.';
  async function add(id,child,actor,address,role='guardian',accepted=true,workspace=school) {
    await db.query('insert into public.academyos_family_links values($1,$2,$3,$4,$5,$6,case when $7 then now() end,null)',
      [id,workspace,child,role,address,actor,accepted]);
  }
  await add(selected,'ami',parent,'parent@example.test');
  await add(selectedTwo,'ami',parentTwo,'second@example.test');
  await add(unselected,'ami',parent,'unselected@example.test');
  await add(studentLink,'ami',parent,'student-ami@example.test','student');
  await add(pending,'ami',null,'pending@example.test','guardian',false);
  await add(otherChild,'sam',parent,'parent@example.test');
  await add(foreign,'ami',parent,'parent@example.test','guardian',true,otherSchool);
  const change = (id,action='share',recipients=[selected,selectedTwo],member='north',student='ami') =>
    rpc('change_parent_summary',member,[action,id,student,title,body,recipients]);
  const recipients = (member='north',student='ami') => rpc('list_counselling_summary_recipients',member,[student]);
  const staff = (id=null,member='north',options) => rpc('read_staff_parent_summaries',member,[id,0],options);
  const guardian = async (id=null,link=selected,actor=parent,email='parent@example.test') =>
    (await db.query('select public.academyos_read_guardian_parent_summaries($1,$2,$3,$4,0) as result',[link,actor,email,id])).rows[0].result;

  assert.deepEqual((await recipients()).map(link=>link.id),[key(82),selected,selectedTwo,unselected]);
  await deny(()=>recipients('alternate'));
  await deny(()=>recipients('teacher'));
  await deny(()=>change(summary,'share',[selected,pending]),'40001');
  await deny(()=>change(summary,'share',[studentLink]),'40001');
  await deny(()=>change(summary,'share',[otherChild]),'40001');
  await deny(()=>change(summary,'share',[foreign]),'40001');
  await deny(()=>change(summary,'share',[selected],'alternate'));
  await deny(()=>change(summary,'share',[selected],'north','sam'));
  await change(summary);
  await change(summary,'share',[selectedTwo,selectedTwo,selected]);
  await deny(()=>change(summary,'share',[selected]),'40001');
  assert.equal((await staff()).records.length,1);
  assert(!('body' in (await staff()).records[0]));
  const own=await staff(summary);
  assert.equal(own.body,body);
  assert.equal(own.recipientEmails,undefined);
  assert.equal(own.recipients.length,2);
  await deny(()=>staff(summary,'alternate'));
  await deny(()=>staff(summary,'teacher'));
  await deny(()=>staff(summary,'north',{workspace:otherSchool}));

  const visible=(await guardian()).records;
  assert.deepEqual(Object.keys(visible[0]).sort(),['id','publishedAt','title']);
  assert.equal(visible[0].title,title);
  const detail=await guardian(summary);
  assert.deepEqual(Object.keys(detail).sort(),['body','id','publishedAt','title']);
  assert.equal(detail.body,body);
  assert.equal((await guardian(summary,selectedTwo,parentTwo,'second@example.test')).body,body);
  assert.deepEqual((await guardian(null,otherChild)).records,[]);
  await deny(()=>guardian(summary,otherChild));
  await deny(()=>guardian(summary,foreign));
  await deny(()=>guardian(summary,unselected,parent,'unselected@example.test'));
  await deny(()=>guardian(summary,studentLink,parent,'student-ami@example.test'));
  await deny(()=>guardian(summary,selected,parentTwo,'parent@example.test'));

  const moved=structuredClone(setup);
  moved.classes[0].studentIds=['sam'];
  moved.classes[1].studentIds.push('ami');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,moved]);
  await deny(()=>staff(summary));
  await deny(()=>change(second));
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[selectedTwo]);
  await deny(()=>guardian(summary,selectedTwo,parentTwo,'second@example.test'));
  assert.equal((await staff(summary)).recipients[1].active,false);
  await db.query('update public.academyos_family_links set user_id=$2 where id=$1',[selected,replacement]);
  await deny(()=>guardian(summary,selected,replacement));
  await db.query('update public.academyos_family_links set user_id=$2 where id=$1',[selected,parent]);
  const disabled=structuredClone(setup);
  disabled.brand.parentPortal=false;
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,disabled]);
  await deny(()=>guardian(summary));
  assert.deepEqual(await recipients(),[]);
  await deny(()=>change(second,'share',[selected]),'40001');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  await deny(()=>change(summary,'withdraw',null,'alternate'));
  await change(summary,'withdraw',null);
  await deny(()=>guardian(summary));
  assert.deepEqual((await guardian()).records,[]);
  assert.equal((await staff(summary)).withdrawn,true);
  await change(second,'share',[selected]);
  const audit=(await db.query("select actor_id,purpose,disclosed from public.academyos_counselling_audit where purpose like 'parent_summary.%'")).rows;
  for(const purpose of ['recipients','staff_list','staff_detail','guardian_list','guardian_detail','withdraw']) {
    assert(audit.some(entry=>entry.purpose==='parent_summary.'+purpose),purpose);
  }
  assert(audit.some(entry=>entry.purpose==='parent_summary.guardian_detail' && entry.actor_id===parent && entry.disclosed[0]===summary));
  assert.equal(audit.filter(entry=>entry.purpose==='parent_summary.share').length,2);
  assert(!JSON.stringify(audit).includes(body));
  assert(!JSON.stringify(audit).includes('parent@example.test'));

  await db.exec('create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
  await deny(()=>recipients(),'55000');
  await deny(()=>staff(),'55000');
  await deny(()=>staff(second),'55000');
  await deny(()=>guardian(),'55000');
  await deny(()=>guardian(second),'55000');
  await deny(()=>change(key(117),'share',[selected]),'55000');
  assert.equal((await db.query('select count(*)::int as total from public.academyos_counselling_parent_summaries')).rows[0].total,2);
  await db.exec('set role authenticated');
  await deny(()=>guardian(second));
  await deny(()=>db.query('select * from public.academyos_counselling_parent_summaries'));
  await db.exec('reset role; set role service_role');
  await deny(()=>db.query('select * from public.academyos_counselling_parent_summaries'));
  await deny(()=>db.query('select * from public.academyos_counselling_summary_recipients'));
  await db.exec('reset role');
  console.log('PASS counselling parent summary scope, distinct recipient links, withdrawal, and fail-closed audits.');
}

async function checkLeadershipTrends(db,rpc) {
  await db.exec(migration('20261201230000_counselling_leadership_trends.sql'));
  const setup=structuredClone(configuration);
  setup.campuses[0].name='North Campus';
  setup.campuses[0].staffIds.push('director');
  setup.campuses[1].name='South Campus';
  setup.campuses[1].staffIds=setup.campuses[1].staffIds.filter(id=>id!=='director');
  const principal=key(120);
  setup.members.push({id:'principal',role:'Principal',name:'Fixture Principal',email:'principal@example.test',status:'Active'});
  setup.campuses[1].inChargeId='principal';
  await db.query("insert into public.academyos_invitations values($1,'principal',$2,'principal@example.test','accepted')",[school,principal]);
  const northIds=Array.from({length:9},(_,i)=>'north-case-'+i);
  const southIds=Array.from({length:3},(_,i)=>'south-case-'+i);
  const [months]=(await db.query("select (date_trunc('month',statement_timestamp() at time zone 'Asia/Kolkata')-interval '1 month'+interval '10 hours')::timestamp at time zone 'Asia/Kolkata' last, "
    +"(date_trunc('month',statement_timestamp() at time zone 'Asia/Kolkata')-interval '2 months'+interval '10 hours')::timestamp at time zone 'Asia/Kolkata' previous")).rows;

  let sequence=200;
  async function referral(id,when,workspace) {
    await db.query("insert into public.academyos_counselling_referrals(id,workspace_id,student_id,class_id,teacher_member_id,teacher_actor_id,reason,created_at) values($1,$2,$3,'red','teacher',$4,'Sensitive referral reason',$5)",
      [key(sequence++),workspace,id,people.teacher.actor,when]);
  }
  for(const [ids,classIndex,member] of [[northIds,0,'north'],[southIds,1,'south']]) {
    const campus=setup.campuses[classIndex].id;
    for(const [i,id] of ids.entries()) {
      setup.students.push({id,name:'Sensitive fixture '+id});
      setup.classes[classIndex].studentIds.push(id);
      const theme=i<5?'academic_pressure':'peer_relationships';
      const workspaceIds= i===0 && classIndex===0?[school,otherSchool]:[school];
      for (const workspace of workspaceIds) {
        await db.query('insert into public.academyos_counselling_cases(workspace_id,student_id,campus_id,counsellor_member_id,counsellor_actor_id,reporting_theme) values($1,$2,$3,$4,$5,$6)',
          [workspace,id,campus,member,people[member].actor,theme]);
        await referral(id,i<5?months.last:months.previous,workspace);
        if (i===5) await referral(id,months.last,workspace);
      }
    }
  }
  await db.query('update public.academyos_workspaces set configuration=$2 where id in ($1,$3)',[school,setup,otherSchool]);

  const leadership=(member='director',role='Director',options) => rpc('counselling_leadership_trends',member,[role],options);
  const themes=(member='north')=>rpc('counselling_case_themes',member,[0]);
  const setTheme=(id,theme,old,member='north')=>rpc('set_counselling_case_theme',member,[id,theme,old]);
  const summary=await leadership();
  assert.deepEqual(Object.keys(summary),['campuses']);
  assert.equal(summary.campuses.length,1);
  const [northCampus]=summary.campuses;
  assert.deepEqual(Object.keys(northCampus).sort(),['campusId','campusName','caseCount','months','themes']);
  assert.equal(northCampus.campusName,'North Campus');
  assert.equal(northCampus.caseCount,11); // Nine fixtures plus the existing cases for ami and sam.
  assert.deepEqual(northCampus.months.map(month=>month.count),[null,null,null,5]);
  assert.deepEqual(northCampus.themes,['academic_pressure']);
  assert(!JSON.stringify(summary).match(/Sensitive|north-case-|studentId|notes|peer_relationships/));
  assert.equal((await leadership('principal','Principal',{actor:principal})).campuses[0].campusName,'South Campus');
  const [southern]=(await leadership('principal','Principal',{actor:principal})).campuses;
  assert.equal(southern.caseCount,null);
  assert(southern.months.every(month=>month.count===null));
  assert.deepEqual(southern.themes,[]);
  assert.equal((await leadership('director','Director',{workspace:otherSchool})).campuses[0].caseCount,null);
  await deny(()=>leadership('teacher'));
  await deny(()=>leadership('north','Counsellor'));
  await deny(()=>leadership('director','Principal'));
  await deny(()=>leadership('director','Director',{revision:0}),'40001');
  await deny(()=>themes('director'));
  await deny(()=>setTheme(northIds[0],'other','academic_pressure','alternate'));
  await deny(()=>setTheme(northIds[0],'unknown','academic_pressure'),'22023');
  await deny(()=>setTheme(northIds[0],'wellbeing','peer_relationships'),'40001');

  assert.equal((await themes()).records.find(item=>item.id===northIds[0]).theme,'academic_pressure');
  await setTheme(northIds[0],null,'academic_pressure');
  await setTheme(northIds[0],null,'academic_pressure');
  assert.deepEqual((await leadership()).campuses[0].themes,[]);
  await setTheme(northIds[0],'peer_relationships',null);
  assert.deepEqual((await leadership()).campuses[0].themes,['peer_relationships']);
  // A total of nine minus five published openings would disclose the remaining four cases.
  const smallRemainder=structuredClone(setup);
  smallRemainder.classes[0].studentIds=smallRemainder.classes[0].studentIds.filter(id=>!northIds.slice(7).includes(id));
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,smallRemainder]);
  const [hiddenTotal]=(await leadership()).campuses;
  assert.equal(hiddenTotal.caseCount,null);
  assert.equal(hiddenTotal.months.at(-1).count,5);

  const moved=structuredClone(setup);
  moved.classes[0].studentIds=moved.classes[0].studentIds.filter(id=>id!==northIds[0]);
  moved.classes[1].studentIds.push(northIds[0]);
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,moved]);
  assert.equal((await leadership()).campuses[0].caseCount,10);
  await deny(()=>setTheme(northIds[0],null,'peer_relationships'));
  moved.campuses[0].staffIds=moved.campuses[0].staffIds.filter(id=>id!=='director');
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,moved]);
  assert.deepEqual((await leadership()).campuses,[]);
  await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,setup]);

  const audit=(await db.query("select actor_id,purpose,disclosed from public.academyos_counselling_audit where purpose in ('leadership.trends','case_theme.list','case_theme.update')")).rows;
  assert(audit.some(row=>row.purpose==='leadership.trends'&&row.actor_id===people.director.actor&&
    JSON.stringify(row.disclosed.summary)===JSON.stringify(summary)));
  assert(audit.filter(row=>row.purpose==='leadership.trends').every(row=>!JSON.stringify(row.disclosed).match(/Sensitive|north-case-|studentId|notes/)));
  assert(audit.some(row=>row.purpose==='case_theme.list'&&row.disclosed.rows.includes(northIds[0])));
  assert.equal(audit.filter(row=>row.purpose==='case_theme.update').length,2);

  await db.exec('create trigger blocking_audit before insert on public.academyos_counselling_audit for each row execute function suppress_counselling_audit()');
  await deny(()=>leadership(),'55000');
  await deny(()=>themes(),'55000');
  await deny(()=>setTheme(northIds[0],'other','peer_relationships'),'55000');
  assert.equal((await db.query('select reporting_theme from public.academyos_counselling_cases where workspace_id=$1 and student_id=$2',
    [school,northIds[0]])).rows[0].reporting_theme,'peer_relationships');
  await db.exec('set role authenticated');
  await deny(()=>leadership());
  await db.exec('reset role; set role service_role');
  await deny(()=>db.query('select reporting_theme from public.academyos_counselling_cases'));
  await db.exec('reset role');
  console.log('PASS audited leadership aggregates, campus isolation, first-referral counts, small-group suppression, and scoped theme edits.');
}

main().catch(error=>{console.error(error);process.exitCode=1});
