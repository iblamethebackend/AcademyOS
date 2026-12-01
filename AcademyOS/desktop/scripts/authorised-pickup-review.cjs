const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,foreign,owner,office,southOffice,unassigned,teacher,parent,otherParent,student,unverified,
  ninaLink,kaiLink,secondLink,studentLink,unverifiedLink,pendingLink,foreignLink]=Array.from({length:18},(_,i)=>uuid(i+1));
const parentEmail='parent@example.test',otherEmail='other-parent@example.test';
const members=[
  ['office',office,'Front office'],['south-office',southOffice,'Front office'],
  ['unassigned',unassigned,'Front office'],['teacher',teacher,'Teacher'],
];
const config={
  school:{timezone:'Asia/Kolkata'},brand:{parentPortal:true},
  members:members.map(([id,,role])=>({id,role,email:id+'@example.test',status:'Active'})),
  campuses:[
    {id:'north',name:'North campus',staffIds:['office'],studentIds:['sam']},
    {id:'south',name:'South campus',inChargeId:'south-office'},
  ],
  classes:[
    {id:'6a',campusId:'north',studentIds:['nina']},
    {id:'7a',campusId:'south',studentIds:['kai']},
  ],
  students:[
    {id:'nina',name:'Nina Patel',admissionNo:'A100'},
    {id:'kai',name:'Kai Patel',admissionNo:'A200'},
    {id:'sam',name:'Sam Shah',admissionNo:'A101'},
  ],
};

function migration(file) {
  return readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8');
}

function definition(file,name) {
  const sql=migration(file);
  const start=sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}

const deny=(promise,code)=>assert.rejects(promise,error=>error.code===code);

async function test() {
  const db=new PGlite();
  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;' +
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);' +
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);' +
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);' +
      'create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,user_id uuid,' +
      'email text,role text,accepted_at timestamptz,revoked_at timestamptz);'
    );
    for(const [file,name] of [
      ['20261126021900_shared_approvals','academyos_approval_campuses'],
      ['20261126012000_school_certificates','academyos_certificate_campus'],
      ['20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'],
      ['20261203140000_parent_teacher_meetings','academyos_ptm_family_scope'],
      ['20261203140000_parent_teacher_meetings','academyos_ptm_local_now'],
      ['20261203160000_student_leave_requests','academyos_student_leave_guardian_scope'],
    ]) await db.exec(definition(file,name));
    await db.exec(migration('20261203190000_authorised_pickup'));

    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,foreign,owner,config]);
    for(const [member,actor] of members)
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,member,actor,member+'@example.test']);
    await db.query("insert into auth.users values ($1,$5,now()),($2,$6,now()),($3,'student@example.test',now()),"+
      "($4,'unverified@example.test',null)",[parent,otherParent,student,unverified,parentEmail,otherEmail]);
    await db.query("insert into public.academyos_family_links values "+
      "($1,$8,'nina',$10,$14,'guardian',now(),null),($2,$8,'kai',$10,$14,'guardian',now(),null),"+
      "($3,$8,'nina',$11,$15,'guardian',now(),null),($4,$8,'nina',$12,'student@example.test','student',now(),null),"+
      "($5,$8,'nina',$13,'unverified@example.test','guardian',now(),null),($6,$8,'nina',$10,$14,'guardian',null,null),"+
      "($7,$9,'nina',$10,$14,'guardian',now(),null)",
      [ninaLink,kaiLink,secondLink,studentLink,unverifiedLink,pendingLink,foreignLink,school,foreign,parent,otherParent,student,
        unverified,parentEmail,otherEmail]);
    const dates=(await db.query("select d::text today,(d-1)::text past from (select (now() at time zone 'Asia/Kolkata')::date d) t")).rows[0];

    const rpc=async(name,args)=>{
      const params=args.map((_,i)=>'$'+(i+1)).join(',');
      return (await db.query('select public.academyos_'+name+'('+params+') as result',args)).rows[0].result;
    };
    const nina=[ninaLink,parent,parentEmail,1];
    const sibling=[kaiLink,parent,parentEmail,1];
    const second=[secondLink,otherParent,otherEmail,1];
    const outside=[foreignLink,parent,parentEmail,1];
    const north=[school,1,office,'office'];
    const south=[school,1,southOffice,'south-office'];
    const read=scope=>rpc('read_family_pickup',scope);
    const change=(scope,id,action,name=null,relationship=null,expires=null)=>
      rpc('change_pickup_permission',[...scope,uuid(id),action,name,relationship,expires]);
    const add=(scope,id,name,relationship='Aunt',expires=null)=>change(scope,id,'add',name,relationship,expires);
    const revoke=(scope,id)=>change(scope,id,'revoke');
    const search=(scope,term)=>rpc('search_office_pickup',[...scope,term]);
    const check=(scope,studentId)=>rpc('check_office_pickup',[...scope,studentId]);

    await db.exec('set role service_role');
    assert.deepEqual(await read(nina),{today:dates.today,people:[]});
    await deny(read([studentLink,student,'student@example.test',1]),'42501');
    await deny(read([unverifiedLink,unverified,'unverified@example.test',1]),'42501');
    await deny(read([pendingLink,parent,parentEmail,1]),'42501');
    await deny(read([ninaLink,parent,'different@example.test',1]),'42501');
    await deny(add(nina,40,'Expired permission','Aunt',dates.past),'22023');
    await add(nina,41,'  Riya   Shah  ','Aunt',dates.today);
    await add(nina,41,'Riya Shah','Aunt',dates.today);
    await deny(add(second,42,'riya shah'),'23505');
    await add(second,43,'Maya Shah','Family friend');
    await add(sibling,44,'Vijay Patel','Uncle');
    await add(outside,45,'Different school person','Aunt');
    assert.deepEqual((await read(nina)).people.map(person=>person.name),['Maya Shah','Riya Shah']);
    assert.deepEqual((await read(sibling)).people.map(person=>person.name),['Vijay Patel']);

    assert.deepEqual((await search(north,'Patel')).students.map(person=>person.id),['nina']);
    assert.deepEqual((await search(south,'Patel')).students.map(person=>person.id),['kai']);
    assert.deepEqual((await search(north,'a100')).students.map(person=>person.id),['nina']);
    assert.deepEqual((await search(north,'Sam')).students.map(person=>person.id),['sam']);
    assert.equal((await search([school,1,unassigned,'unassigned'],'Patel')).campusMissing,true);
    await deny(search([school,1,teacher,'teacher'],'Patel'),'42501');
    await deny(search([school,1,owner,'office'],'Patel'),'42501');
    await deny(check(north,'kai'),'42501');
    await deny(check(south,'nina'),'42501');
    const result=await check(north,'nina');
    assert.deepEqual(result.people,(await read(second)).people);
    assert.ok(result.checkedAt);
    assert.deepEqual(Object.keys(result.people[0]).sort(),['expiresOn','id','name','relationship']);

    await deny(revoke(sibling,41),'42501');
    await deny(revoke(outside,41),'42501');
    await revoke(second,41);
    await revoke(second,41);
    assert.deepEqual((await check(north,'nina')).people.map(person=>person.name),['Maya Shah']);
    await add(nina,46,'Riya Shah','Aunt',dates.today);
    await db.exec('reset role');
    await db.query('update public.academyos_pickup_permissions set expires_on=$2 where id=$1',[uuid(46),dates.past]);
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[secondLink]);
    await db.exec('set role service_role');
    assert.deepEqual((await check(north,'nina')).people,[]);
    assert.deepEqual((await read(nina)).people,[]);
    await deny(revoke(second,46),'42501');
    await deny(db.query('select * from public.academyos_pickup_permissions'),'42501');
    await db.exec('set role authenticated');
    await deny(read(nina),'42501');
    await deny(check(north,'nina'),'42501');
    await db.exec('reset role');
    const moved=structuredClone(config);
    moved.classes[0].campusId='south';
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,moved]);
    await db.exec('set role service_role');
    await deny(check(north,'nina'),'40001');
    await deny(check([school,2,office,'office'],'nina'),'42501');
    assert.equal((await check([school,2,southOffice,'south-office'],'nina')).student.campus,'South campus');
    console.log('Authorised pickup passed linked-guardian scoping, campus lookup, expiry, revocation, read grants, and retries.');
  } finally {await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
