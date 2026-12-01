const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school, foreign, owner, teacher, otherTeacher, principal, office, finance, library, parent, link,
  student,studentLink,otherStudent,otherStudentLink] = Array.from({length:15},(_,i)=>uuid(i+1));
const parentEmail = 'parent@example.test';
const members = [
  ['teacher',teacher,'Teacher'],['other',otherTeacher,'Teacher'],['principal',principal,'Principal'],
  ['office',office,'Front office'],['finance',finance,'Finance'],['library',library,'Library'],
];
const configuration = {
  brand:{parentPortal:true,studentPortal:true},
  academic:{name:'2026–27'},
  campuses:[
    {id:'north',name:'North campus',staffIds:['principal'],studentIds:['unassigned']},
    {id:'south',name:'South campus',staffIds:[]},
  ],
  members:members.map(([id,,role])=>({id,role,name:id,email:id+'@example.test',status:'Active'})),
  classes:[
    {id:'6a',classTeacherId:'teacher',campusId:'north',studentIds:['nina','sam'],
      subjectTeachers:[{memberId:'other',subject:'English'}]},
    {id:'6b',classTeacherId:'other',campusId:'north',studentIds:['kai']},
    {id:'7a',classTeacherId:'other',campusId:'south',studentIds:['uma']},
  ],
  students:['nina','sam','kai','uma','unassigned'].map((id,index)=>({id,name:id,grade:'Class 6',admissionNo:'A'+(index+1)})),
};

function migration(file) {
  return readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8');
}
function definition(file,name) {
  const sql = migration(file);
  const start = sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}
const deny = (result,code,match) => assert.rejects(result,error=>error.code===code && (!match||match.test(error.message)));

async function check() {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth;' +
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);' +
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,school_name text,revision integer,configuration jsonb);' +
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);' +
      'create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,user_id uuid,' +
      'email text,role text,accepted_at timestamptz,revoked_at timestamptz);' +
      'grant select,update on public.academyos_workspaces,public.academyos_family_links to service_role;' +
      'grant select on public.academyos_invitations to service_role;');
    for (const name of ['20261126004744_connected_fees','20261126012000_school_certificates',
      '20261126014500_examination_report_cards','20261126021900_shared_approvals','20261126023500_library_circulation']) {
      await db.exec(migration(name));
    }
    await db.exec(definition('20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'));
    for (const name of ['academyos_ptm_active_teacher','academyos_ptm_teacher_scope']) {
      await db.exec(definition('20261203140000_parent_teacher_meetings',name));
    }
    await db.exec(definition('20261203160000_student_leave_requests','academyos_student_leave_class'));
    await db.exec('revoke all on function public.academyos_student_leave_class(jsonb,text) from public,anon,authenticated,service_role;');
    await db.query("insert into public.academyos_workspaces values ($1,$3,'Riverdale',1,$4),($2,$3,'Other school',1,$4)",
      [school,foreign,owner,configuration]);
    for (const [member,actor] of members) {
      await db.query('insert into auth.users values($1,$2,now())',[actor,member+'@example.test']);
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted'),($5,$2,$3,$4,'accepted')",
        [school,member,actor,member+'@example.test',foreign]);
    }
    await db.query('insert into auth.users values($1,$2,now())',[parent,parentEmail]);
    await db.query("insert into public.academyos_family_links values($1,$2,'nina',$3,$4,'guardian',now(),null)",[link,school,parent,parentEmail]);

    const rpc = async (name,args) => {
      const params = args.map((_,index)=>'$'+(index+1)).join(',');
      const {rows} = await db.query('select public.academyos_'+name+'('+params+') as result',args);
      return rows[0].result;
    };
    const actions = {office:['Front office',office],finance:['Finance',finance],library:['Library',library],
      principal:['Principal',principal],guardian:['guardian',parent]};
    const write = (id,revision,as,action,values={},workspace=school,setupRevision=1) => {
      const [role,actor] = actions[as];
      return rpc('update_certificate',[workspace,setupRevision,uuid(id),revision,actor,role,as==='guardian'?null:as,action,
        {today:'2026-12-01',...values}]);
    };
    const row = async id => (await db.query('select * from public.academyos_certificates where id=$1',[uuid(id)])).rows[0];
    const primaryScope = [school,1,teacher,'teacher','6a'];
    const otherScope = [school,1,otherTeacher,'other','6b'];
    const read = (scope=primaryScope,reviewed=false) => rpc('read_class_certificates',[...scope,reviewed,0]);
    const review = (scope,id,revision,decision,note=null) =>
      rpc('review_class_certificate',[...scope,uuid(id),revision,decision,note]);
    const pendingLeadership = () => rpc('approvals_inbox',[school,1,principal,'Principal','principal','pending',0]);
    const classRequired = /class teacher must approve/;

    await db.exec('set role service_role');
    await write(30,0,'office','request',{studentId:'nina',kind:'transfer'});
    await write(30,1,'finance','clear_finance');
    await write(31,0,'office','request',{studentId:'sam',kind:'bonafide'});
    await db.exec('reset role');
    await db.exec(migration('20261203170000_class_teacher_certificate_review'));
    await db.exec(migration('20261203220000_character_certificates'));
    await db.query('insert into auth.users values($1,$2,now()),($3,$4,now())',
      [student,'nina@example.test',otherStudent,'kai@example.test']);
    await db.query("insert into public.academyos_family_links values($1,$2,'nina',$3,'nina@example.test','student',now(),null)," +
      "($4,$2,'kai',$5,'kai@example.test','student',now(),null)",[studentLink,school,student,otherStudentLink,otherStudent]);
    await db.exec('set role service_role');
    assert.equal((await row(30)).class_review,null);
    assert.equal((await row(30)).revision,2);
    await write(30,2,'library','clear_library');
    await write(30,3,'principal','approve');
    assert.equal((await row(30)).status,'approved');
    assert.deepEqual((await read()).records.map(item=>[item.id,item.revision]),[[uuid(31),2]]);
    await deny(review(primaryScope,31,1,'approved'),'40001');

    const parentRequest = {link,email:parentEmail,kind:'bonafide',note:'Application paperwork'};
    await deny(write(33,0,'guardian','request',{...parentRequest,link:uuid(99)}),'22023');
    await write(33,0,'guardian','request',parentRequest);
    await write(33,0,'guardian','request',parentRequest);
    await write(34,0,'office','request',{studentId:'kai',kind:'transfer'});
    await write(35,0,'office','request',{studentId:'nina',kind:'bonafide'},foreign);
    await write(36,0,'office','request',{studentId:'unassigned',kind:'bonafide'});
    assert.equal((await row(36)).class_review,null);
    await write(36,1,'finance','clear_finance');
    const mine = (await read()).records;
    assert.deepEqual(mine.map(item=>item.id),[uuid(33),uuid(31)]);
    assert.equal(mine[0].note,'Application paperwork');
    assert.equal(Object.hasOwn(mine[0],'finance_at'),false);
    assert.deepEqual((await read(otherScope)).records.map(item=>item.id),[uuid(34)]);
    await deny(read([school,1,otherTeacher,'other','6a']),'42501');
    await deny(review(otherScope,33,1,'approved'),'42501');
    await deny(review(primaryScope,35,1,'approved'),'42501');
    await deny(write(33,1,'finance','clear_finance'),'22023',classRequired);
    await deny(write(33,1,'library','clear_library'),'22023',classRequired);
    await deny(write(33,1,'principal','approve'),'22023',classRequired);
    await deny(write(33,1,'office','issue'),'22023',classRequired);
    assert.equal((await pendingLeadership()).pending,0);

    await review(primaryScope,33,1,'approved','Confirmed for the parent.');
    await review(primaryScope,33,1,'approved','Confirmed for the parent.');
    assert.equal((await row(33)).revision,2);
    await deny(review(primaryScope,33,2,'declined'),'40001');
    await write(33,2,'finance','clear_finance');
    await write(33,3,'library','clear_library');
    assert.deepEqual((await pendingLeadership()).items.map(item=>item.id),[uuid(33)]);
    await write(33,4,'principal','approve');
    await write(33,5,'office','issue');
    const issued = await row(33);
    assert.equal(issued.status,'issued');
    assert.equal(issued.serial,1);
    assert.equal(issued.document.admissionNo,'A1');
    assert.equal(issued.class_review_note,'Confirmed for the parent.');

    await review(primaryScope,31,2,'declined','Please correct the request.');
    assert.equal((await row(31)).status,'declined');
    assert.equal((await row(31)).class_review_note,'Please correct the request.');
    assert.equal((await row(31)).approver,null);
    await deny(write(31,3,'finance','clear_finance'),'22023');
    await write(37,0,'office','request',{studentId:'sam',kind:'bonafide'});
    await write(37,1,'office','cancel');
    await deny(review(primaryScope,37,2,'approved'),'40001');
    assert.deepEqual((await read(primaryScope,true)).records.map(item=>item.class_review),['approved','declined']);

    await review(otherScope,34,1,'approved');
    await write(34,2,'finance','clear_finance');
    await write(34,3,'library','clear_library');
    await write(34,4,'principal','approve');
    await deny(write(34,5,'office','issue'),'22023',/leaving date/);
    await write(34,5,'office','issue',{departureOn:'2026-11-30'});
    assert.equal((await row(34)).status,'issued');
    assert.equal((await row(34)).serial,2);

    const characterRequest = {...parentRequest,kind:'character'};
    await deny(write(38,0,'guardian','request',characterRequest,foreign),'22023',/linked to your account/);
    await write(38,0,'guardian','request',{...characterRequest,studentId:'sam'});
    await write(38,0,'guardian','request',characterRequest);
    assert.equal((await row(38)).student_id,'nina');
    await deny(write(39,0,'office','request',{studentId:'nina',kind:'character'}),'23505');
    await write(39,0,'office','request',{studentId:'kai',kind:'character'});
    assert.equal((await row(39)).class_review,'pending');
    assert.equal((await read()).records[0].kind,'character');
    await deny(review(otherScope,38,1,'approved'),'42501');
    await deny(write(38,1,'office','issue'),'22023',classRequired);
    await review(primaryScope,38,1,'approved');
    await deny(write(38,2,'principal','approve'),'22023',/unavailable/);

    const fee = (id,action,values) => rpc('write_fee',[school,1,finance,uuid(id),action,values]);
    await fee(40,'charge',{studentId:'nina',title:'Library service fee',amount:50,dueOn:'2026-12-01'});
    await deny(write(38,2,'finance','clear_finance'),'22023',/outstanding fee balance/);
    await fee(41,'receipt',{chargeId:uuid(40),amount:50,method:'cash',reference:''});
    await write(38,2,'finance','clear_finance');

    const circulation = (id,action,values={}) =>
      rpc('update_library',[school,1,library,action,uuid(id),'2026-12-01',values]);
    await circulation(42,'add_book',{title:'Library test book'});
    await circulation(43,'add_copy',{bookId:uuid(42),code:'CHAR-01'});
    const checkout = {copyId:uuid(43),studentId:'nina',dueOn:'2026-12-10'};
    await circulation(44,'checkout',checkout);
    await deny(write(38,3,'library','clear_library'),'22023',/open library loans/);
    await circulation(44,'return');
    await write(38,3,'library','clear_library');
    const characterApproval = (await pendingLeadership()).items.find(item=>item.id===uuid(38));
    assert.equal(characterApproval?.title,'Character certificate');
    await deny(write(38,4,'office','issue'),'22023',/unavailable/);
    await write(38,4,'principal','approve');
    const history = await rpc('approvals_inbox',[school,1,principal,'Principal','principal','history',0]);
    assert.equal(history.items.find(item=>item.targetId===uuid(38))?.title,'Character certificate');

    await circulation(45,'checkout',checkout);
    await deny(write(38,5,'office','issue'),'22023',/open library loans/);
    await circulation(45,'return');
    await write(38,5,'office','issue');
    await deny(write(38,5,'office','issue'),'40001');
    const character = await row(38);
    assert.equal(character.status,'issued');
    assert.equal(character.serial,3);
    assert.equal(character.departure_on,null);
    assert.equal(character.document.admissionNo,'A1');

    await db.exec('reset role');
    await db.exec(migration('20261203230000_student_id_cards'));
    await db.exec('set role service_role');
    const readCard = (linkId=studentLink,actor=student,email='nina@example.test',revision=1) =>
      rpc('read_student_id_card',[linkId,actor,email,revision]);
    const idCardRequest = {studentId:'nina',kind:'id_card'};
    await deny(write(46,0,'guardian','request',{link,email:parentEmail,kind:'id_card'}),'42501');
    await write(46,0,'office','request',idCardRequest);
    await write(46,0,'office','request',idCardRequest);
    await deny(write(47,0,'office','request',idCardRequest),'23505');
    assert.equal((await row(46)).class_review,null);
    const cardApproval = (await pendingLeadership()).items.find(item=>item.id===uuid(46));
    assert.equal(cardApproval?.title,'Student ID card');
    assert.match(cardApproval.at,/^\d{4}-\d{2}-\d{2}/);
    assert.deepEqual(await readCard(),{card:null});
    assert.equal(await readCard(otherStudentLink),null);
    assert.equal(await readCard(studentLink,student,'incorrect@example.test'),null);
    assert.equal(await readCard(link,parent,parentEmail),null);
    await deny(write(46,1,'finance','clear_finance'),'22023',/unavailable/);
    await deny(write(46,1,'library','clear_library'),'22023',/unavailable/);
    await deny(write(46,1,'office','issue'),'22023',/unavailable/);
    await write(48,0,'office','request',{studentId:'uma',kind:'id_card'});
    await deny(write(48,1,'principal','approve'),'42501');

    await write(46,1,'principal','approve');
    assert.deepEqual(await readCard(),{card:null});
    await fee(49,'charge',{studentId:'nina',title:'Existing fee',amount:50,dueOn:'2026-12-01'});
    await write(46,2,'office','issue');
    await deny(write(46,2,'office','issue'),'40001');
    const idCard = await row(46);
    assert.equal(idCard.serial,4);
    assert.equal(idCard.status,'issued');
    assert.equal(idCard.decided_by,principal);
    assert.equal(idCard.approver,'principal');
    assert.equal(idCard.approver_role,'Principal');
    assert.equal(idCard.finance_at,null);
    assert.equal(idCard.library_at,null);
    const cardHistory = await rpc('approvals_inbox',[school,1,principal,'Principal','principal','history',0]);
    const cardDecision = cardHistory.items.find(item=>item.targetId===uuid(46));
    assert.equal(cardDecision?.title,'Student ID card');
    assert.equal(cardDecision.actorName,'principal');
    assert.equal((await readCard()).card.document.admissionNo,'A1');
    assert.deepEqual(await readCard(otherStudentLink,otherStudent,'kai@example.test'),{card:null});

    await write(50,0,'office','request',idCardRequest);
    assert.equal((await readCard()).card.serial,4);
    await write(50,1,'principal','approve');
    await write(50,2,'office','issue');
    assert.equal((await readCard()).card.serial,5);
    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[studentLink]);
    await db.exec('set role service_role');
    assert.equal(await readCard(),null);

    await db.exec('set role authenticated');
    await deny(readCard(),'42501');
    await deny(read(),'42501');
    await deny(review(primaryScope,33,2,'approved'),'42501');
    await deny(db.query('select class_review_note from public.academyos_certificates'),'42501');
    await db.exec('reset role');
    const changed = structuredClone(configuration);
    changed.classes[0].classTeacherId='other';
    changed.classes[2].studentIds.push('kai');
    changed.classes[1].studentIds=[];
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,changed]);
    await db.exec('set role service_role');
    await deny(read(),'40001');
    await deny(read([school,2,teacher,'teacher','6a']),'42501');
    assert.deepEqual((await read([school,2,otherTeacher,'other','6a'],true)).records.map(item=>item.id),[uuid(38),uuid(33),uuid(31)]);
    assert.deepEqual((await read([school,2,otherTeacher,'other','7a'],true)).records,[]);
    await deny(review([school,2,otherTeacher,'other','7a'],34,1,'approved'),'42501');
    console.log('Certificate review, scope, legacy clearance, final approval, issuance and student ID card regressions passed.');

    await db.exec('reset role');
    await db.exec(migration('20261126004114_connected_admissions'));
    await db.exec('revoke all on function public.academyos_school_calendar_staff_scope(uuid,integer,uuid,text,boolean) from public,anon,authenticated,service_role;');
    await db.exec(migration('20261204060000_admissions_id_card_handoff'));
    const [enrolled,otherCampus,notEnrolled,foreignAdmission,admissionsStaff] = [60,61,62,63,64].map(uuid);
    const intake = structuredClone(configuration);
    intake.members.push({id:'admissions',name:'Admissions staff',role:'Admissions',status:'Active',email:'admissions@example.test'});
    intake.campuses[0].staffIds.push('office','admissions');
    intake.classes[0].studentIds.push(enrolled,notEnrolled);
    intake.classes[2].studentIds.push(otherCampus);
    for (const [id,name,admissionNo] of [[enrolled,'Enrolled Student','A60'],[otherCampus,'Other Campus Student','A61'],
      [notEnrolled,'Pending Student','A62']]) intake.students.push({id,name,grade:'Class 6',admissionNo});
    await db.query('update public.academyos_workspaces set configuration=$2,revision=3 where id=$1',[school,intake]);
    await db.query("insert into auth.users values($1,'admissions@example.test',now())",[admissionsStaff]);
    await db.query("insert into public.academyos_invitations values($1,'admissions',$2,'admissions@example.test','accepted')",
      [school,admissionsStaff]);
    for (const [id,workspace,stage,classId,admissionNo] of [[enrolled,school,'admitted','6a','A60'],
      [otherCampus,school,'admitted','7a','A61'],[notEnrolled,school,'applied',null,null],[foreignAdmission,foreign,'admitted','6a','A63']]) {
      await db.query(
        'insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,stage,'+
        "receipt_reference,enrolled_class_id,admission_number) values($1,$2,'Application name','Guardian','guardian@example.test',"+
        "'Class 6',$3,case when $3='admitted' then 'Existing record' end,$4,$5)",[id,workspace,stage,classId,admissionNo],
      );
    }

    const handoff = (admission=enrolled,request=null,actor=office,member='office',note=null,revision=3) =>
      rpc('admissions_id_card',[school,revision,actor,member,admission,request,note]);
    await db.exec('set role authenticated');
    await deny(handoff(),'42501');
    await db.exec('set role service_role');
    assert.deepEqual(await handoff(),{
      available:true,student:'Enrolled Student',admissionNo:'A60',grade:'Class 6',campus:'North campus',
      canRequest:true,hasOtherCampusRequest:false,card:null,
    });
    assert.deepEqual(await handoff(otherCampus),{available:false});
    await deny(handoff(otherCampus,uuid(65)),'42501');
    assert.equal(await handoff(notEnrolled,uuid(65)),null);
    assert.equal(await handoff(foreignAdmission,uuid(65)),null);
    await deny(handoff(enrolled,null,office,'office',null,2),'40001');
    await deny(handoff(enrolled,uuid(65),teacher,'teacher'),'42501');
    assert.equal((await handoff(enrolled,null,admissionsStaff,'admissions')).canRequest,false);
    await deny(handoff(enrolled,uuid(65),admissionsStaff,'admissions'),'42501');
    await deny(handoff(enrolled,uuid(65),office,'office','a'.repeat(301)),'22023');

    const requested = await handoff(enrolled,uuid(65),office,'office','Ready for review');
    assert.equal(requested.canRequest,false);
    assert.deepEqual(requested.card,{id:uuid(65),status:'requested',serial:null,issuedOn:null});
    const savedRequest = await row(65);
    assert.equal(savedRequest.student_id,enrolled);
    assert.equal(savedRequest.student_label,'Enrolled Student');
    assert.equal(savedRequest.admission_number,'A60');
    assert.equal(savedRequest.campus_id,'north');
    assert.equal(savedRequest.note,'Ready for review');
    assert.equal(savedRequest.requested_by,office);
    assert.deepEqual(await handoff(enrolled,uuid(65),office,'office','Ready for review'),requested);
    await deny(handoff(enrolled,uuid(66)),'23505');
    await deny(write(66,0,'office','request',{studentId:enrolled,kind:'id_card'},school,3),'23505');

    await write(65,1,'principal','decline',{note:'Please check the school record'},school,3);
    assert.equal((await handoff()).card.status,'declined');
    assert.equal((await handoff()).canRequest,true);
    await handoff(enrolled,uuid(66));
    await write(66,1,'office','cancel',{},school,3);
    assert.equal((await handoff()).card.status,'cancelled');
    assert.equal((await handoff()).canRequest,true);

    await write(67,0,'office','request',{studentId:enrolled,kind:'id_card'},school,3);
    assert.equal((await handoff()).card.id,uuid(67));
    await write(67,1,'principal','approve',{},school,3);
    assert.equal((await handoff()).card.status,'approved');
    await write(67,2,'office','issue',{},school,3);
    const issuedCard = await handoff();
    assert.equal(issuedCard.card.status,'issued');
    assert.equal(issuedCard.card.serial,(await row(67)).serial);
    assert.equal(issuedCard.card.issuedOn,'2026-12-01');
    assert.equal(issuedCard.canRequest,false);
    await deny(handoff(enrolled,uuid(68)),'23505');

    await write(68,0,'office','request',{studentId:otherCampus,kind:'id_card'},school,3);
    await db.exec('reset role');
    intake.classes[0].studentIds.push(otherCampus);
    intake.classes[2].studentIds=[];
    await db.query('update public.academyos_workspaces set configuration=$2,revision=4 where id=$1',[school,intake]);
    await db.exec('set role service_role');
    const moved = await handoff(otherCampus,null,office,'office',null,4);
    assert.equal(moved.hasOtherCampusRequest,true);
    assert.equal(moved.card,null);
    assert.equal(moved.canRequest,false);
    await deny(handoff(otherCampus,uuid(69),office,'office',null,4),'23505');
    console.log('Admissions ID card scope, prefilled request, duplicate protection, retry, approval and issuance passed.');

  } finally {
    await db.close();
  }
}
check().catch(error=>{console.error(error);process.exitCode=1});
