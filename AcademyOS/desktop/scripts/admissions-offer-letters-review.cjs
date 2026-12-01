const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school,foreign,owner,office,principal,director,southLead,standard,exception,special,foreignApp,legacy] =
  Array.from({length:12},(_,i)=>uuid(i+1));
const zone = 'Asia/Kolkata';
const past = new Date(Date.now()+300*60000).toISOString().slice(0,16);
const actors = [
  ['office',office,'Admissions'],['north-lead',principal,'Principal'],
  ['director',director,'Director'],['south-lead',southLead,'Principal'],
];
const configuration = {
  school:{name:'Riverdale School',email:'admissions@example.test',phone:'+91 55555 01010'},
  academic:{name:'2026–27'},
  campuses:[{id:'north',name:'North campus',staffIds:['north-lead']},{id:'south',name:'South campus',staffIds:['south-lead']}],
  members:actors.map(([id,,role])=>({id,role,name:id,email:id+'@example.test',status:'Active'})),
};
const deny = (promise,code,match) => assert.rejects(promise,error=>error.code===code&&(!match||match.test(error.message)));

async function run() {
  const db = new PGlite();
  const migrate = name => db.exec(readFileSync(join(__dirname,'..','supabase','migrations',name+'.sql'),'utf8'));
  const rpc = async (name,args) => {
    const parameters = args.map((_,index)=>'$'+(index+1)).join(',');
    return (await db.query('select public.academyos_'+name+'('+parameters+') as result',args)).rows[0].result;
  };
  const seed = (id,workspace,stage='interaction') => db.query(
    "insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,stage)"+
    " values($1,$2,'Test Applicant','Test Guardian','guardian@example.test','Class 4',$3)",[id,workspace,stage],
  );
  const assessment = (id,revision,outcome,workspace=school) => rpc('save_admission_appointment',[
    workspace,1,id,revision,office,'record_appointment_outcome',zone,{kind:'interview',startsAt:past,outcome},
  ]);
  const save = (id,revision,action,values,{workspace=school,actor=office,member='office'}={}) =>
    rpc('save_admission_offer',[workspace,1,id,revision,actor,member,action,zone,values]);
  const decide = (id,revision,[member,actor,role],action,note=null) =>
    rpc('decide_admission_offer',[school,1,id,revision,actor,member,role,action,note]);
  const inbox = ([member,actor,role],tab='pending') => rpc('approvals_inbox',[school,1,actor,role,member,tab,0]);
  const advance = (id,revision,values={}) => rpc('update_admission',[school,1,id,revision,office,'advance',values]);
  const application = async id => (await db.query('select stage,revision from public.academyos_admissions where id=$1',[id])).rows[0];
  const offer = async id => (await db.query('select * from public.academyos_admission_offers where admission_id=$1',[id])).rows[0];
  const issued = async workspace => (await db.query(
    "select serial from public.academyos_admission_offers where workspace_id=$1 and status='issued' order by serial",
    [workspace],
  )).rows.map(row=>Number(row.serial));

  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);'+
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,school_name text,revision integer,configuration jsonb,updated_at timestamptz);'+
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);'+
      'create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,user_id uuid,'+
      'email text,role text,accepted_at timestamptz,revoked_at timestamptz);'+
      'grant select,update on public.academyos_workspaces,public.academyos_family_links to service_role;'+
      'grant select on public.academyos_invitations to service_role;');
    for (const name of [
      '20261126004114_connected_admissions','20261126004744_connected_fees','20261126012000_school_certificates',
      '20261126014500_examination_report_cards','20261126021900_shared_approvals','20261204000000_admissions_document_checklist',
      '20261204010000_admissions_seat_matrix','20261204020000_admissions_enquiry_response','20261204030000_admissions_appointments',
    ]) await migrate(name);
    await db.query("insert into public.academyos_workspaces values($1,$3,'Riverdale',1,$4,now()),($2,$3,'Other school',1,$4,now())",
      [school,foreign,owner,configuration]);
    for (const [member,actor] of actors) {
      const email=member+'@example.test';
      await db.query('insert into auth.users values($1,$2,now())',[actor,email]);
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,member,actor,email]);
    }
    for (const id of [standard,exception,special]) await seed(id,school);
    await seed(foreignApp,foreign);
    await seed(legacy,school,'offered');
    await migrate('20261204040000_admissions_offer_letters');

    await db.exec('set role service_role');
    const normal={campusId:'north',standard:true};
    await deny(save(standard,1,'issue',normal),'22023',/Complete an interview/);
    await assessment(standard,1,'recommended');
    await deny(advance(standard,2),'22023',/Issue an offer letter/);
    await deny(save(standard,2,'issue',{campusId:'north'}),'22023',/approval/);
    await deny(save(standard,2,'issue',{...normal,campusId:'invented'}),'22023',/campus/);
    const first = await Promise.allSettled([save(standard,2,'issue',normal),save(standard,2,'issue',normal)]);
    assert.equal(first.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(first.find(result=>result.status==='rejected').reason.code,'40001');
    assert.deepEqual(await application(standard),{stage:'offered',revision:3});
    const firstLetter = await offer(standard);
    assert.equal(Number(firstLetter.serial),1);
    assert.equal(firstLetter.issued_by,office);
    assert.deepEqual(firstLetter.document,{
      student:'Test Applicant',guardian:'Test Guardian',grade:'Class 4',campus:'North campus',school:'Riverdale School',
      academicYear:'2026–27',email:'admissions@example.test',phone:'+91 55555 01010',issuer:'office',
    });
    await deny(save(standard,3,'issue',normal),'40001');

    await assessment(exception,1,'not_recommended');
    await deny(save(exception,2,'issue',normal),'22023',/approval/);
    await deny(save(exception,2,'request_exception',{campusId:'north',reason:'Why'}),'22023');
    const reason='Principal review requested for an exceptional application.';
    await save(exception,2,'request_exception',{campusId:'north',reason},{actor:principal,member:'north-lead'});
    assert.equal((await offer(exception)).status,'pending');
    assert.equal((await offer(exception)).serial,null);
    await deny(save(exception,3,'issue',normal),'22023',/approval/);
    await deny(rpc('save_admission_appointment',[school,1,exception,3,office,'schedule_appointment',zone,
      {kind:'entrance_test',startsAt:new Date(Date.now()+450*60000).toISOString().slice(0,16)}]),'40001',/locked/);
    assert.equal((await inbox(actors[1])).pending,0);
    assert.equal((await inbox(actors[3])).pending,0);
    const pending = await inbox(actors[2]);
    assert.equal(pending.pending,1);
    assert.equal(pending.items[0].workflow,'admission_offer');
    assert.match(pending.items[0].note,/not-recommended outcome/);
    assert.match(pending.items[0].note,/exceptional application/);
    await deny(decide(exception,1,actors[0],'approve'),'42501');
    await deny(decide(exception,1,actors[1],'approve'),'42501',/Another reviewer/);
    await deny(decide(exception,1,actors[3],'approve'),'42501',/campus/);
    await deny(decide(exception,1,actors[2],'decline'),'22023');
    await decide(exception,1,actors[2],'decline','Provide the missing rationale.');
    assert.equal((await offer(exception)).status,'declined');
    assert.equal((await offer(exception)).decision_note,'Provide the missing rationale.');
    await deny(save(exception,3,'issue',normal),'22023',/approval/);

    await save(exception,3,'request_exception',{campusId:'north',reason:'The updated rationale was reviewed by Admissions.'});
    assert.equal((await inbox(actors[1])).pending,1);
    await deny(decide(exception,1,actors[1],'approve'),'40001');
    await decide(exception,3,actors[1],'approve');
    assert.equal((await application(exception)).stage,'interaction');
    await save(exception,4,'issue',{campusId:'south'});
    const approvedLetter = await offer(exception);
    assert.equal(Number(approvedLetter.serial),2);
    assert.equal(approvedLetter.document.campus,'North campus');
    assert.equal(approvedLetter.decided_by,principal);
    assert.equal(approvedLetter.reviewer_role,'Principal');
    assert.equal((await inbox(actors[2],'history')).items.filter(item=>item.workflow==='admission_offer').length,2);

    await assessment(special,1,'recommended');
    await save(special,2,'request_exception',{campusId:'south',reason:'Management quota exception.'});
    await decide(special,1,actors[2],'approve');
    await assessment(foreignApp,1,'recommended',foreign);
    await deny(save(foreignApp,2,'issue',normal),'40001');
    await Promise.all([save(special,3,'issue',{}),save(foreignApp,2,'issue',normal,{workspace:foreign})]);
    assert.deepEqual(await issued(school),[1,2,3]);
    assert.deepEqual(await issued(foreign),[1]);
    await advance(legacy,1,{receiptReference:'EXISTING-REF'});
    assert.equal((await application(legacy)).stage,'fee_verified');

    await db.exec('reset role');
    const calendarSql = readFileSync(join(__dirname,'..','supabase','migrations','20261203120000_shared_school_calendar.sql'),'utf8');
    const scopeStart = calendarSql.indexOf('create function public.academyos_school_calendar_staff_scope(');
    await db.exec(calendarSql.slice(scopeStart,calendarSql.indexOf('$$;',scopeStart)+3));
    await migrate('20261204070000_student_master_register');
    await migrate('20261204080000_admissions_sibling_priority');

    const [candidate,unreviewed,southOffice,withdrawn] = [uuid(20),uuid(21),uuid(22),uuid(23)];
    const schoolRoster = structuredClone(configuration);
    schoolRoster.campuses[0].staffIds.push('office');
    schoolRoster.campuses[1].staffIds.push('south-office');
    schoolRoster.members.push({id:'south-office',role:'Front office',email:'south-office@example.test',status:'Active'});
    schoolRoster.students=[
      {id:'north-sibling',name:'North Student',grade:'Class 4',admissionNo:'N-401'},
      {id:'south-sibling',name:'South Student',grade:'Class 4',admissionNo:'S-401'},
      {id:unreviewed,name:'Self',grade:'Class 4',admissionNo:'N-402'},
    ];
    schoolRoster.classes=[
      {id:'north',campusId:'north',grade:'Class 4',section:'A',studentIds:['north-sibling',unreviewed],seatCapacity:2},
      {id:'south',campusId:'south',grade:'Class 4',section:'B',studentIds:['south-sibling'],seatCapacity:2,rteReservedSeats:1},
    ];
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,schoolRoster]);
    await db.query("insert into auth.users values($1,'south-office@example.test',now())",[southOffice]);
    await db.query("insert into public.academyos_invitations values($1,'south-office',$2,'south-office@example.test','accepted')",
      [school,southOffice]);
    await seed(candidate,school);
    await seed(unreviewed,school,'enquiry');
    await seed(withdrawn,school,'withdrawn');

    const north={actor:office,member:'office'};
    const south={actor:southOffice,member:'south-office'};
    const readSibling = (id,staff=north) => rpc('read_admission_sibling',[school,1,staff.actor,staff.member,id]);
    const writeSibling = (id,revision,studentId,staff=north) =>
      rpc('write_admission_sibling',[school,1,staff.actor,staff.member,id,revision,studentId?'confirm':'clear',studentId]);
    const flags = async (ids,workspace=school) => (await db.query(
      'select * from public.academyos_admission_sibling_flags($1,$2)',[workspace,ids])).rows;

    await db.exec('set role service_role');
    await deny(db.query('select * from public.academyos_admission_sibling_confirmations'),'42501');
    assert.deepEqual(await flags([candidate]),[]);
    assert.equal(await readSibling(foreignApp),null);
    await deny(readSibling(candidate,{actor:principal,member:'north-lead'}),'42501');
    await deny(writeSibling(foreignApp,1,'north-sibling'),'40001');
    await deny(writeSibling(withdrawn,1,'north-sibling'),'40001');
    await deny(writeSibling(candidate,1,'missing-student'),'42501');
    await deny(writeSibling(candidate,1,'south-sibling'),'42501');
    await deny(writeSibling(unreviewed,1,unreviewed),'22023');
    await writeSibling(unreviewed,1,'south-sibling',south);
    assert.equal((await readSibling(unreviewed,south)).sibling.name,'South Student');
    await writeSibling(unreviewed,2,null,south);
    assert.deepEqual(await flags([unreviewed]),[]);

    await writeSibling(candidate,1,'north-sibling');
    await writeSibling(candidate,2,'north-sibling');
    assert.equal((await application(candidate)).revision,2);
    await deny(writeSibling(candidate,1,null),'40001');
    await deny(writeSibling(candidate,2,null,south),'42501');
    assert.deepEqual(await readSibling(candidate,south),{
      revision:2,status:'confirmed',sibling:null,campusMissing:false,canEdit:false,
    });
    assert.equal((await readSibling(candidate)).sibling.admissionNo,'N-401');
    assert.deepEqual(await flags([candidate,foreignApp]),[{admission_id:candidate,status:'confirmed'}]);
    assert.deepEqual(await flags([candidate],foreign),[]);

    await assessment(candidate,2,'not_recommended');
    await deny(save(candidate,3,'issue',normal),'22023',/approval/);
    await save(candidate,3,'request_exception',{campusId:'north',reason:'Existing school criteria still require review.'});
    assert.equal((await readSibling(candidate)).canEdit,false);
    await deny(writeSibling(candidate,4,null),'40001',/locked/);
    assert.ok((await inbox(actors[1])).items.some(item=>item.id===candidate));
    assert.ok(!(await inbox(actors[3])).items.some(item=>item.id===candidate));
    await deny(decide(candidate,1,actors[3],'approve'),'42501',/campus/);
    await decide(candidate,1,actors[1],'approve');
    await deny(writeSibling(candidate,4,null),'40001',/locked/);
    await save(candidate,4,'issue',normal);
    assert.equal((await offer(candidate)).document.campus,'North campus');
    assert.equal((await offer(candidate)).document.sibling,undefined);
    await advance(candidate,5,{receiptReference:'EXISTING-REF'});
    await deny(advance(candidate,6,{classId:'north',seatCategory:'general',admissionNumber:'N-403'}),'22023',/section is full/);
    await deny(advance(candidate,6,{classId:'south',seatCategory:'general',admissionNumber:'N-403'}),'22023',/no general seats/);
    assert.equal((await application(candidate)).stage,'fee_verified');

    await db.exec('reset role');
    schoolRoster.classes[0].studentIds=[unreviewed];
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,schoolRoster]);
    await db.exec('set role service_role');
    assert.deepEqual(await flags([candidate]),[{admission_id:candidate,status:'needs_recheck'}]);
    await db.exec('reset role');
    const events=(await db.query('select action,student_ids from public.academyos_student_register_events')).rows;
    assert.ok(events.some(event=>event.action==='view'&&event.student_ids.includes('north-sibling')));
    const confirmations=(await db.query(
      'select admission_id,cleared_by,cleared_at from public.academyos_admission_sibling_confirmations')).rows;
    assert.equal(confirmations.length,2);
    assert.equal(confirmations.find(row=>row.admission_id===unreviewed).cleared_by,southOffice);
    assert.ok(confirmations.find(row=>row.admission_id===unreviewed).cleared_at);
    await db.exec('set role authenticated');
    await deny(flags([candidate]),'42501');
    await deny(readSibling(candidate),'42501');
    await deny(writeSibling(candidate,6,null),'42501');
    await deny(offer(standard),'42501');
    await deny(save(foreignApp,2,'issue',normal,{workspace:foreign}),'42501');
    await deny(decide(exception,1,actors[2],'approve'),'42501');
  } finally {
    await db.close();
  }
}

run().then(()=>console.log('Offer approvals, sibling priority and campus scope, unchanged seat limits and RTE rules, and legacy admissions passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
