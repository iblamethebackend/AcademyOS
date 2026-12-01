const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school,otherSchool,actor,overdue,fresh,advanced,withdrawn,today,beforeToday,otherEnquiry,
  answeredToday,answeredAtMidnight,answeredEarlier,clockTest] = Array.from({length:14},(_,i)=>uuid(i+1));
const cutoff = '2026-12-01T02:00:00Z';
const asOf = '2026-12-02T02:00:00Z';
const deny = (promise,code,message) => assert.rejects(promise,error=>error.code===code&&(!message||message.test(error.message)));

async function run() {
  const db = new PGlite();
  const migrate = version => db.exec(readFileSync(join(__dirname,'..','supabase','migrations',version+'.sql'),'utf8'));
  const seed = (id,workspace,createdAt,stage='enquiry',followUpOn=null) => db.query(
    "insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,created_at,stage,follow_up_on)"+
    " values($1,$2,'Test Student','Test Guardian','guardian@example.test','Class 4',$3,$4,$5)",
    [id,workspace,createdAt,stage,followUpOn],
  );
  const setResponse = (id,time) => db.query(
    "update public.academyos_admissions set first_response_at=$2,first_response_channel='phone',first_response_by=$3 where id=$1",
    [id,time,actor],
  );
  const log = (id,revision,channel,workspace=school) => db.query(
    "select public.academyos_update_admission($1,1,$2,$3,$4,'first_response',$5)",
    [workspace,id,revision,actor,{channel}],
  );
  const metrics = async (workspace=school,zone='Asia/Kolkata') => (await db.query(
    'select public.academyos_admissions_response_metrics($1,$2,$3) as totals',[workspace,zone,asOf],
  )).rows[0].totals;

  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create table auth.users(id uuid primary key);'+
      'create table public.academyos_workspaces(id uuid primary key,configuration jsonb,revision integer,updated_at timestamptz);'+
      'grant select,update on public.academyos_workspaces to service_role;',
    );
    for (const version of ['20261126004114_connected_admissions','20261204000000_admissions_document_checklist',
      '20261204010000_admissions_seat_matrix']) await migrate(version);
    await db.query('insert into auth.users values($1)',[actor]);
    await db.query("insert into public.academyos_workspaces values($1,'{}',1,now()),($2,'{}',1,now())",[school,otherSchool]);
    await seed(overdue,school,cutoff,'enquiry','2026-12-02');
    await seed(fresh,school,'2026-12-01T02:00:01Z');
    await seed(advanced,school,'2026-12-01T01:00:00Z','applied','2026-12-01');
    await seed(withdrawn,school,'2026-12-01T01:00:00Z','withdrawn','2026-12-01');
    await seed(today,school,'2026-12-01T18:30:00Z','applied');
    await seed(beforeToday,school,'2026-12-01T18:29:59Z');
    await seed(otherEnquiry,otherSchool,cutoff);

    await migrate('20261204020000_admissions_enquiry_response');
    const oldRows = await db.query('select first_response_at from public.academyos_admissions');
    assert.equal(oldRows.rows.length,7);
    assert.ok(oldRows.rows.every(row=>row.first_response_at===null));
    await seed(answeredToday,school,'2026-12-01T22:00:00Z');
    await seed(answeredAtMidnight,school,'2026-12-01T15:30:00Z');
    await seed(answeredEarlier,school,'2026-12-01T17:00:00Z');
    await setResponse(answeredToday,'2026-12-01T23:00:00Z');
    await setResponse(answeredAtMidnight,'2026-12-01T18:30:00Z');
    await setResponse(answeredEarlier,'2026-12-01T18:29:59Z');
    await deny(setResponse(fresh,'2026-12-01T02:00:00Z'),'23514');

    await db.exec('set role service_role');
    assert.deepEqual(await metrics(),{
      dayStartsAt:'2026-12-01T18:30:00+00:00',newToday:2,overdueEnquiries:1,averageResponseSeconds:7200,
    });
    assert.deepEqual(await metrics(school,'UTC'),{
      dayStartsAt:'2026-12-02T00:00:00+00:00',newToday:0,overdueEnquiries:1,averageResponseSeconds:null,
    });
    assert.deepEqual(await metrics(otherSchool),{
      dayStartsAt:'2026-12-01T18:30:00+00:00',newToday:0,overdueEnquiries:1,averageResponseSeconds:null,
    });
    const counts = await db.query('select sum(due)::integer as due from public.academyos_admissions_summary($1,$2)',[school,'2026-12-02']);
    assert.equal(counts.rows[0].due,2);
    await deny(log(otherEnquiry,1,'phone'),'40001');
    await deny(log(withdrawn,1,'email'),'40001',/closed/);
    await deny(log(overdue,1,'sms'),'22023',/Choose how/);
    await deny(log(overdue,1,undefined),'22023',/Choose how/);

    await db.exec('reset role');
    await seed(clockTest,school,new Date(Date.now()-25*60*60*1000).toISOString(),'enquiry','2026-12-02');
    await db.exec('set role service_role');
    const attempts = await Promise.allSettled([log(clockTest,1,'email'),log(clockTest,1,'email')]);
    assert.equal(attempts.filter(attempt=>attempt.status==='fulfilled').length,1);
    assert.equal(attempts.find(attempt=>attempt.status==='rejected').reason.code,'40001');
    await deny(log(clockTest,2,'phone'),'40001',/already been logged/);

    const logged = (await db.query(
      'select stage,revision,first_response_channel,first_response_by,first_response_at>=created_at as valid from public.academyos_admissions where id=$1',
      [clockTest],
    )).rows[0];
    assert.deepEqual(logged,{stage:'enquiry',revision:2,first_response_channel:'email',first_response_by:actor,valid:true});
    await db.exec('set role authenticated');
    await deny(metrics(),'42501');
    await deny(log(fresh,1,'phone'),'42501');
    await deny(db.query('select first_response_at from public.academyos_admissions'),'42501');
  } finally {
    await db.close();
  }
}

run().then(()=>console.log('Enquiry response logging, school-time metrics, overdue boundary, and workspace isolation passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
