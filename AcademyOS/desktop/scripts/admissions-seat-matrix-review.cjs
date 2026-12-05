const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const ts = require('typescript');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

require.extensions['.ts'] = (module, filename) => {
  const source = readFileSync(filename,'utf8');
  const {outputText} = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  module._compile(outputText,filename);
};
const {classSeats,saveClass,validClassConfiguration} = require('../src/features/school-setup/lib/classes.ts');

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const [school,staff,general,rte,other,legacy] = Array.from({length:6},(_,i)=>uuid(i+1));
const grade = 'Class 11';
const science = {id:'science',campusId:'main',grade,section:'A',stream:'Science',seatCapacity:3,rteReservedSeats:1,studentIds:['s1']};
const commerce = {id:'commerce',campusId:'main',grade,section:'A',stream:'Commerce',seatCapacity:2,rteReservedSeats:1,
  studentIds:['s2'],rteStudentIds:['s2']};
const setup = {
  academic:{grades:[grade]},campuses:[{id:'main'},{id:'north'}],members:[],
  classes:[science,commerce,{id:'legacy',grade,section:'B',studentIds:[]}],
  students:[{id:'s1',admissionNo:'A1'},{id:'s2',admissionNo:'A2'}],
};

const deny = (promise,code,message) => assert.rejects(promise,error=>error.code===code&&(!message||message.test(error.message)));

function checkClassConfiguration() {
  assert.ok(validClassConfiguration(setup));
  assert.deepEqual(classSeats(science),{capacity:3,occupied:1,available:2,rteReserved:1,generalAvailable:1,rteAvailable:1,full:false});
  assert.equal(classSeats(commerce).rteAvailable,0);
  assert.equal(classSeats(setup.classes[2]).available,null);
  assert.equal(classSeats({...science,studentIds:['s1',general],rteStudentIds:[]}).generalAvailable,0);
  assert.equal(classSeats({...science,seatCapacity:0,studentIds:[],rteReservedSeats:0}).full,true);
  assert.equal(saveClass(setup,{...science,id:'north-science',campusId:'north',studentIds:[]}).classes.length,4);
  assert.throws(()=>saveClass(setup,{...science,id:'duplicate',stream:' science ',studentIds:[]}),/same grade, section and stream/);
  assert.throws(()=>saveClass(setup,{...science,seatCapacity:1}),/more general-seat students/);
  assert.throws(()=>saveClass(setup,{...science,rteReservedSeats:4}),/fit within/);
  assert.throws(()=>saveClass(setup,{...science,rteStudentIds:['s2']}),/students selected/);
  assert.throws(()=>saveClass(setup,{...commerce,rteReservedSeats:0}),/more RTE students/);
  assert.equal(validClassConfiguration({...setup,classes:[{...science,seatCapacity:2.5}]}),false);
}

function migration(file) {
  return readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8');
}

async function checkDatabase() {
  const db = new PGlite();
  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;' +
      'create table auth.users(id uuid primary key);' +
      'create table public.academyos_workspaces(id uuid primary key,configuration jsonb,revision integer,updated_at timestamptz);' +
      'grant select,update on public.academyos_workspaces to service_role;'
    );
    for (const version of ['20261126004114_connected_admissions','20261204000000_admissions_document_checklist','20261204010000_admissions_seat_matrix']) {
      await db.exec(migration(version));
    }
    await db.query('insert into auth.users values($1)',[staff]);
    await db.query('insert into public.academyos_workspaces values($1,$2,1,now())',[school,setup]);
    for (const applicant of [general,rte,other,legacy]) {
      await db.query(
        'insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,stage,receipt_reference)' +
        " values($1,$2,'QA Student','QA Parent','parent@example.test',$3,'fee_verified','QA1')",
        [applicant,school,grade]
      );
    }
    const admit = (application,classId,seatCategory,schoolRevision) =>
      db.query('select public.academyos_update_admission($1,$2,$3,1,$4,$5,$6)',
        [school,schoolRevision,application,staff,'advance',{classId,seatCategory,admissionNumber:'A-'+application.slice(-2)}]);
    const classes = async () => (await db.query(
      "select configuration->'classes' as classes from public.academyos_workspaces where id=$1",[school]
    )).rows[0].classes;

    await db.exec('set role service_role');
    const attempts = await Promise.allSettled([admit(general,'science','general',1),admit(other,'science','general',1)]);
    assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(attempts.find(result=>result.status==='rejected').reason.code,'40001');
    const remaining = attempts[0].status==='fulfilled'?other:general;
    await deny(admit(remaining,'science','general',2),'22023',/no general seats/);
    assert.equal(classSeats((await classes())[0]).rteAvailable,1);
    await admit(rte,'science','rte',2);
    const [fullScience] = await classes();
    assert.deepEqual(fullScience.rteStudentIds,[rte]);
    assert.equal(classSeats(fullScience).full,true);
    await deny(admit(remaining,'science','rte',3),'22023',/section is full/);
    await deny(admit(remaining,'commerce','rte',3),'22023',/no reserved RTE seats/);
    await admit(remaining,'commerce','general',3);
    await deny(admit(legacy,'legacy','rte',4),'22023',/no reserved RTE seats/);
    await deny(admit(legacy,'legacy','invalid',4),'22023',/valid admission seat type/);
    await admit(legacy,'legacy',undefined,4);
    const [,fullCommerce,legacyClass] = await classes();
    assert.deepEqual(fullCommerce.rteStudentIds,['s2']);
    assert.equal(classSeats(fullCommerce).full,true);
    assert.deepEqual(legacyClass.studentIds,[legacy]);
    assert.equal((await db.query("select count(*)::integer as total from public.academyos_admissions where stage='admitted'")).rows[0].total,4);
    await db.exec('set role authenticated');
    await deny(admit(legacy,'legacy','general',5),'42501');
  } finally {
    await db.close();
  }
}

checkClassConfiguration();
checkDatabase().then(()=>console.log('Seat counts, roster validation, protected RTE capacity, concurrent enrolment, and legacy sections passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
