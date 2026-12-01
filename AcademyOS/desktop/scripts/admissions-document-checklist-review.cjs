const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school,otherSchool,staff,active,closed] = Array.from({length:5},(_,i)=>uuid(i+1));
const grade = 'Class 6';
const schoolSetup = {academic:{grades:[grade]},classes:[{id:'6a',grade,studentIds:[]}],students:[]};
const enquiry = {studentName:'Nina Patel',guardianName:'QA Parent',email:'parent@example.test',
  grade,source:'Walk-in',followUpOn:'2026-12-03'};
const received = {
  birth_certificate:'received',previous_tc:'verified',previous_report_card:'received',address_proof:'verified',
};

function migration(file) {
  return readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8');
}

const deny = (promise,code) => assert.rejects(promise,error=>error.code===code);

async function test() {
  const db = new PGlite();
  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;' +
      'create table auth.users(id uuid primary key);' +
      'create table public.academyos_workspaces(id uuid primary key,configuration jsonb,revision integer,updated_at timestamptz);' +
      'grant select,update on public.academyos_workspaces to service_role;'
    );
    await db.exec(migration('20261126004114_connected_admissions'));
    await db.query('insert into auth.users values($1)',[staff]);
    await db.query('insert into public.academyos_workspaces values($1,$3,1,now()),($2,$3,1,now())',[school,otherSchool,schoolSetup]);

    const update = (action,id,revision,values={},workspace=school,setupRevision=1) =>
      db.query('select public.academyos_update_admission($1,$2,$3,$4,$5,$6,$7)',
        [workspace,setupRevision,id,revision,staff,action,values]);
    const save = (revision,documentChecklist,workspace=school) =>
      update('documents',active,revision,{documentChecklist},workspace);
    const application = async (id=active) => (await db.query(
      'select * from public.academyos_admissions where id=$1',[id]
    )).rows[0];

    await db.exec('set role service_role');
    await update('create',active,0,enquiry);
    await update('advance',active,1);
    await update('advance',active,2);
    await update('advance',active,3);
    await update('advance',active,4,{receiptReference:'QA-REC-1'});
    await update('create',closed,0,{...enquiry,studentName:'Sam Rao'});
    await update('withdraw',closed,1);

    await db.exec('reset role');
    await db.exec(migration('20261204000000_admissions_document_checklist'));
    await db.exec('set role service_role');
    assert.deepEqual((await application()).document_checklist,{});
    assert.deepEqual((await application(closed)).document_checklist,{});
    await deny(save(5,received,otherSchool),'40001');
    await deny(update('documents',closed,2,{documentChecklist:received}),'40001');
    await deny(save(5,null),'22023');
    for (const invalid of [{extra:'received'},{birth_certificate:'lost'},{photo:null},{photo:['received']}]) {
      await deny(save(5,invalid),'23514');
    }
    assert.equal((await application()).revision,5);

    await save(5,received);
    let record = await application();
    assert.deepEqual(record.document_checklist,received);
    assert.equal(record.stage,'fee_verified');
    assert.equal(record.follow_up_on.toISOString().slice(0,10),'2026-12-03');
    assert.equal(record.receipt_reference,'QA-REC-1');
    assert.equal(record.revision,6);
    await deny(save(5,{photo:'verified'}),'40001');
    await save(6,received);
    assert.equal((await application()).revision,6);

    await save(6,{...received,photo:'received'});
    await save(7,received);
    assert.equal((await application()).document_checklist.photo,undefined);
    await update('advance',active,8,{classId:'6a',admissionNumber:'QA-102'});
    record = await application();
    assert.equal(record.stage,'admitted');
    assert.equal(record.admission_number,'QA-102');
    assert.deepEqual(record.document_checklist,received);
    await deny(update('documents',active,9,{documentChecklist:{}},school,2),'40001');
    const {rows:[roster]} = await db.query('select configuration from public.academyos_workspaces where id=$1',[school]);
    assert.deepEqual(roster.configuration.classes[0].studentIds,[active]);

    await db.exec('set role authenticated');
    await deny(db.query('select document_checklist from public.academyos_admissions'),'42501');
    await deny(save(9,received),'42501');
    console.log('Admissions document persistence, validation, revision safety, school isolation, and enrolment regressions passed.');
  } finally {
    await db.close();
  }
}

test().catch(error=>{console.error(error);process.exitCode=1});
