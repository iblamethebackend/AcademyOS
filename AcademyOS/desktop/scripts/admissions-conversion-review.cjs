const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,foreign,owner,director,principal,southLead,unassignedLead,admissions] =
  Array.from({length:8},(_,index)=>uuid(index+1));
const members = [
  ['director',director,'Director'],['north-lead',principal,'Principal'],['south-lead',southLead,'Principal'],
  ['unassigned-lead',unassignedLead,'Principal'],['admissions',admissions,'Admissions'],
];
const setup = {
  academic:{grades:['Class 4','Class 6']},
  campuses:[
    {id:'north',name:'North campus',staffIds:['north-lead']},
    {id:'south',name:'South campus',inChargeId:'south-lead'},
  ],
  classes:[{id:'class-north',campusId:'north'}],
  members:members.map(([id,,role])=>({id,role,status:'Active',email:id+'@example.test'})),
};
const counts = (enquiries,applied,interaction,offered,enrolled) => ({enquiries,applied,interaction,offered,enrolled});
const sql = file => readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8');
const deny = (promise,code) => assert.rejects(promise,error=>error.code===code);

async function check() {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create table auth.users(id uuid primary key);'+
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,configuration jsonb,revision integer);'+
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);');
    await db.exec(sql('20261126004114_connected_admissions'));
    const approval = sql('20261126021900_shared_approvals');
    await db.exec(approval.slice(approval.indexOf('create function public.academyos_approval_member('),
      approval.indexOf('create function public.academyos_routed_reviewer(')));
    const offers = sql('20261204040000_admissions_offer_letters');
    await db.exec(offers.slice(0,offers.indexOf('alter table public.academyos_approval_events drop constraint'))+'commit;');
    await db.exec(sql('20261204090000_admissions_conversion_reporting'));

    await db.query('insert into public.academyos_workspaces values($1,$3,$4,1),($2,$3,$4,1)',[school,foreign,owner,setup]);
    for (const [id,actor] of members) {
      await db.query('insert into auth.users values($1)',[actor]);
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,id,actor,id+'@example.test']);
    }
    async function seed(n,stage,grade,opened,campus=null,offerStatus='issued',workspace=school) {
      const id = uuid(n);
      await db.query(`insert into public.academyos_admissions(
          id,workspace_id,student_name,guardian_name,guardian_email,grade,stage,created_at,receipt_reference,enrolled_class_id,admission_number
        ) values($1,$2,'Private applicant','Private guardian','private@example.test',$3,$4,$5,
          case when $4='admitted' then 'Existing record' end,case when $4='admitted' then 'class-north' end,
          case when $4='admitted' then 'ST-'||$1::uuid::text end)`,[id,workspace,grade,stage,opened]);
      if (campus) await db.query(`insert into public.academyos_admission_offers(
        admission_id,workspace_id,campus_id,status,serial,issued_on,issued_at,document,exception_reason,requested_at
      ) values($1,$2,$3,$4,
        case when $4='issued' then $5::bigint end,
        case when $4='issued' then date '2026-02-05' end,
        case when $4='issued' then timestamptz '2026-02-05 00:00Z' end,
        case when $4='issued' then '{"student":"Private applicant"}'::jsonb end,
        case when $4='pending' then 'Existing reason' end,
        case when $4='pending' then timestamptz '2026-02-05 00:00Z' end)`,[id,workspace,campus,offerStatus,n]);
      return id;
    }

    // 18:30 UTC is midnight in the school's timezone.
    const enrolled = await seed(20,'admitted','Class 4','2025-12-31T18:30:00Z','south');
    await seed(21,'enquiry','Class 4','2025-12-31T18:29:59Z');
    const withdrawn = await seed(22,'withdrawn','Class 4','2026-01-05T10:00Z','north');
    await seed(23,'interaction','Class 6','2026-01-06T10:00Z','south','pending');
    await seed(24,'applied','Class 6','2026-01-31T18:29:59Z');
    await seed(25,'enquiry','Class 4','2026-01-31T18:30:00Z');
    await seed(26,'enquiry','Class 4','2026-01-12T10:00Z');
    await seed(27,'offered','Old grade','2026-01-15T10:00Z','archived');
    await seed(28,'admitted','Class 4','2026-01-05T10:00Z','north','issued',foreign);
    await seed(29,'withdrawn','Class 4','2026-01-07T10:00Z','south');
    await db.query(`insert into public.academyos_admission_events values
      ($1,2,'applied',null,'2026-01-08 00:00Z'),($1,3,'interaction',null,'2026-01-09 00:00Z'),
      ($1,4,'offered',null,'2026-02-05 00:00Z'),($1,5,'offered',null,'2026-02-05 02:00Z'),
      ($1,6,'withdrawn',null,'2026-02-06 00:00Z'),($2,6,'admitted',null,'2026-02-10 00:00Z')`,[withdrawn,enrolled]);

    const report = async ({workspace=school,revision=1,actor=director,member='director',role='Director',
      from='2026-01-01',through='2026-01-31',zone='Asia/Kolkata',grade=null,campus=null,unassigned=false}={}) =>
      (await db.query('select public.academyos_admissions_conversion($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result',
        [workspace,revision,actor,member,role,from,through,zone,grade,campus,unassigned])).rows[0].result;
    const asPrincipal = {role:'Principal',actor:principal,member:'north-lead'};

    await db.exec('set role anon');
    await deny(report(),'42501');
    await db.exec('set role authenticated');
    await deny(report(),'42501');
    await db.exec('set role service_role');
    const all = await report();
    assert.deepEqual(all.totals,counts(7,6,5,4,1));
    assert.deepEqual(all.campusRows.map(row=>[row.campusId,row.grade,row.counts]),[
      ['north','Class 4',counts(2,2,2,2,1)],['south','Class 4',counts(1,1,1,1,0)],
      ['south','Class 6',counts(1,1,1,0,0)],['archived','Old grade',counts(1,1,1,1,0)],
    ]);
    assert.deepEqual(all.unassignedRows,[
      {grade:'Class 4',counts:counts(1,0,0,0,0)},{grade:'Class 6',counts:counts(1,1,0,0,0)},
    ]);
    assert.deepEqual(all.grades,['Class 4','Class 6','Old grade']);
    assert.equal(JSON.stringify(all).includes('Private applicant'),false);
    assert.equal(JSON.stringify(all).includes('private@example.test'),false);

    const gradeAtCampus = await report({grade:'Class 6',campus:'south'});
    assert.deepEqual(gradeAtCampus.totals,counts(1,1,1,0,0));
    assert.deepEqual(gradeAtCampus.campusRows.map(row=>row.campusId),['south']);
    assert.equal(gradeAtCampus.unassignedRows,null);
    assert.deepEqual((await report({grade:'Class 6',unassigned:true})).totals,counts(1,1,0,0,0));
    assert.deepEqual((await report({unassigned:true})).campusRows,[]);
    assert.deepEqual((await report({from:'2026-01-01',through:'2026-01-01'})).totals,counts(1,1,1,1,1));
    assert.deepEqual((await report({from:'2025-01-01',through:'2025-01-01'})).totals,counts(0,0,0,0,0));

    const scoped = await report(asPrincipal);
    assert.deepEqual(scoped.totals,counts(2,2,2,2,1));
    assert.deepEqual(scoped.campuses,[{id:'north',name:'North campus'}]);
    assert.deepEqual(scoped.grades,['Class 4','Class 6']);
    assert.equal(scoped.unassignedRows,null);
    assert.deepEqual((await report({...asPrincipal,actor:southLead,member:'south-lead'})).totals,counts(2,2,2,1,0));
    const noCampus = await report({...asPrincipal,actor:unassignedLead,member:'unassigned-lead'});
    assert.equal(noCampus.campusMissing,true);
    assert.deepEqual(noCampus.totals,counts(0,0,0,0,0));
    await deny(report({...asPrincipal,campus:'south'}),'42501');
    await deny(report({...asPrincipal,unassigned:true}),'42501');
    await deny(report({...asPrincipal,role:'Director'}),'42501');
    await deny(report({actor:admissions,member:'admissions'}),'42501');
    await deny(report({workspace:foreign}),'42501');
    await deny(report({revision:2}),'40001');
    await deny(report({from:'2026-02-01',through:'2026-01-31'}),'22023');
    await deny(report({from:'2026-01-01',through:'9999-12-31'}),'22023');
    console.log('Admissions cohorts, school dates, later progression, historical counts, campus and grade filters, and Principal isolation passed.');
  } finally {
    await db.close();
  }
}

check().catch(error=>{console.error(error);process.exitCode=1});
