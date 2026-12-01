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

    await db.exec('set role authenticated');
    await deny(offer(standard),'42501');
    await deny(save(foreignApp,2,'issue',normal,{workspace:foreign}),'42501');
    await deny(decide(exception,1,actors[2],'approve'),'42501');
  } finally {
    await db.close();
  }
}

run().then(()=>console.log('Offer numbering, approval routing, school isolation, immutable issue details and legacy admissions passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
