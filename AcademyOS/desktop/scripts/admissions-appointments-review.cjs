const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school,otherSchool,actor,applied,legacy,offered,otherApplication,concurrent] = Array.from({length:8},(_,i)=>uuid(i+1));
const zone = 'Asia/Kolkata';
const localTime = (minutesAhead) => new Date(Date.now()+(330+minutesAhead)*60000).toISOString().slice(0,16);
const deny = (promise,code,message) => assert.rejects(promise,error=>error.code===code&&(!message||message.test(error.message)));

async function run() {
  const db = new PGlite();
  const migrate = version => db.exec(readFileSync(join(__dirname,'..','supabase','migrations',version+'.sql'),'utf8'));
  const seed = (id,workspace,stage) => db.query(
    "insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,stage)"+
    " values($1,$2,'Test Student','Test Guardian','guardian@example.test','Class 4',$3)",[id,workspace,stage],
  );
  const save = (id,revision,action,values,workspace=school) => db.query(
    'select public.academyos_save_admission_appointment($1,1,$2,$3,$4,$5,$6,$7)',[workspace,id,revision,actor,action,zone,values],
  );
  const schedule = (id,revision,values,workspace) => save(id,revision,'schedule_appointment',values,workspace);
  const outcome = (id,revision,values) => save(id,revision,'record_appointment_outcome',values);
  const advance = (id,revision,values={}) => db.query(
    "select public.academyos_update_admission($1,1,$2,$3,$4,'advance',$5)",[school,id,revision,actor,values],
  );
  const stage = async id => (await db.query(
    'select stage,revision from public.academyos_admissions where id=$1',[id],
  )).rows[0];
  const appointments = async id => (await db.query(
    "select id,kind,to_char(starts_at,'YYYY-MM-DD\"T\"HH24:MI') as starts_at,location,outcome,notes,updated_by,"+
    'outcome_recorded_at is not null as recorded from public.academyos_admission_appointments where admission_id=$1 order by starts_at',
    [id],
  )).rows;

  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create table auth.users(id uuid primary key);'+
      'create table public.academyos_workspaces(id uuid primary key,configuration jsonb,revision integer,updated_at timestamptz);'+
      'grant select,update on public.academyos_workspaces to service_role;',
    );
    for (const version of ['20261126004114_connected_admissions','20261204000000_admissions_document_checklist',
      '20261204010000_admissions_seat_matrix','20261204020000_admissions_enquiry_response']) await migrate(version);
    await db.query('insert into auth.users values($1)',[actor]);
    await db.query("insert into public.academyos_workspaces values($1,'{}',1,now()),($2,'{}',1,now())",[school,otherSchool]);
    await seed(applied,school,'applied');
    await seed(legacy,school,'interaction');
    await seed(offered,school,'offered');
    await seed(otherApplication,otherSchool,'applied');
    await seed(concurrent,school,'applied');
    await migrate('20261204030000_admissions_appointments');

    await db.exec('set role service_role');
    await deny(advance(legacy,1),'22023',/Record an outcome/);
    const interview = {kind:'interview',startsAt:localTime(120),location:'Admissions office'};
    await deny(schedule(applied,1,{...interview,startsAt:localTime(-15)}),'22023',/future appointment/);
    await deny(schedule(applied,1,{...interview,kind:'invalid'}),'22023',/Choose an interview/);
    await deny(schedule(otherApplication,1,interview),'40001');
    await schedule(applied,1,interview);
    assert.deepEqual(await stage(applied),{stage:'interaction',revision:2});
    assert.deepEqual((await db.query(
      'select revision,stage,actor from public.academyos_admission_events where admission_id=$1',[applied],
    )).rows,[{revision:2,stage:'interaction',actor}]);
    const [appointment] = await appointments(applied);
    assert.equal(appointment.starts_at,interview.startsAt);
    assert.equal(appointment.updated_by,actor);
    const reschedule = {...interview,appointmentId:appointment.id,startsAt:localTime(180),location:'Room 4'};
    await deny(schedule(applied,1,reschedule),'40001');
    await deny(schedule(applied,2,interview),'40001',/already has an appointment/);
    await deny(schedule(otherApplication,1,reschedule,otherSchool),'40001',/appointment changed/);
    await schedule(applied,2,reschedule);
    const [changed] = await appointments(applied);
    assert.equal(changed.id,appointment.id);
    assert.equal(changed.starts_at,reschedule.startsAt);
    assert.equal(changed.location,reschedule.location);
    await deny(outcome(applied,3,{appointmentId:appointment.id,outcome:'recommended'}),'22023',/after the appointment/);
    await deny(advance(applied,3),'22023',/Record an outcome/);

    // Simulate the appointment time passing without changing the server clock.
    await db.query('update public.academyos_admission_appointments set starts_at=$2 where id=$1',[appointment.id,localTime(-60)]);
    await deny(outcome(applied,3,{appointmentId:appointment.id,outcome:'invalid'}),'22023',/Choose an appointment outcome/);
    await outcome(applied,3,{appointmentId:appointment.id,outcome:'no_show',notes:'Did not arrive'});
    assert.equal((await appointments(applied))[0].notes,'Did not arrive');
    await deny(advance(applied,4),'22023',/complete at least one/);
    await outcome(applied,4,{kind:'interview',startsAt:localTime(-20),outcome:'recommended',notes:'Follow-up interview completed'});
    await schedule(applied,5,{kind:'entrance_test',startsAt:localTime(90)});
    await deny(advance(applied,6),'22023',/all scheduled appointments/);
    const testAppointment = (await appointments(applied)).find(item=>item.kind==='entrance_test');
    await db.query('update public.academyos_admission_appointments set starts_at=$2 where id=$1',[testAppointment.id,localTime(-10)]);
    await outcome(applied,6,{appointmentId:testAppointment.id,outcome:'not_recommended'});
    await advance(applied,7);
    assert.deepEqual(await stage(applied),{stage:'offered',revision:8});
    assert.deepEqual((await appointments(applied)).map(item=>[item.outcome,item.recorded]),
      [['no_show',true],['recommended',true],['not_recommended',true]]);
    await deny(schedule(applied,8,reschedule),'40001');

    await outcome(legacy,1,{kind:'entrance_test',startsAt:localTime(-60),outcome:'recommended'});
    await advance(legacy,2);
    assert.deepEqual(await stage(legacy),{stage:'offered',revision:3});
    await advance(offered,1,{receiptReference:'EXISTING-REF'});
    assert.deepEqual(await stage(offered),{stage:'fee_verified',revision:2});

    const attempts = await Promise.allSettled([schedule(concurrent,1,interview),schedule(concurrent,1,interview)]);
    assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(attempts.find(result=>result.status==='rejected').reason.code,'40001');
    assert.equal((await appointments(concurrent)).length,1);

    await db.exec('set role authenticated');
    await deny(appointments(applied),'42501');
    await deny(schedule(otherApplication,1,interview,otherSchool),'42501');
  } finally {
    await db.close();
  }
}

run().then(()=>console.log('Appointment scheduling, outcome gates, legacy applications and workspace isolation passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
