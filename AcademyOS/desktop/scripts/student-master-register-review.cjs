const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,otherSchool,office,admissions,teacher,guardian,noCampus]=[1,2,3,4,5,6,7].map(uuid);
const members=[
  ['office',office,'Front office'],['admissions',admissions,'Admissions'],['teacher',teacher,'Teacher'],
  ['unassigned',noCampus,'Front office'],
];
const roster={
  members:members.map(([id,,role])=>({id,role,email:id+'@example.test',status:'Active'})),
  campuses:[
    {id:'north',name:'North campus',staffIds:['office','teacher'],inChargeId:'admissions',studentIds:['legacy','ambiguous']},
    {id:'south',name:'South campus',staffIds:['admissions'],studentIds:['ambiguous','moved']},
  ],
  classes:[
    {id:'6a',grade:'Class 6',section:'A',campusId:'north',studentIds:['enrolled','moved','wrong-class-roster']},
    {id:'7b',grade:'Class 7',section:'B',stream:'General',campusId:'south',studentIds:['sibling','other']},
  ],
  students:[
    {id:'enrolled',name:'Riya Shah',admissionNo:'A-60',grade:'Class 6'},
    {id:'sibling',name:'Aditya Shah',admissionNo:'A-61',grade:'Class 7'},
    {id:'legacy',name:'Legacy enrolment',admissionNo:'LEG-1',grade:'Class 4'},
    {id:'moved',name:'Moved student',admissionNo:'A-62',grade:'Class 6'},
    {id:'other',name:'Another student',admissionNo:'A-63',grade:'Class 7'},
    {id:'ambiguous',name:'Ambiguous student',admissionNo:'A-64',grade:'Class 6'},
    {id:'unrostered',name:'Unrostered student',admissionNo:'A-65',grade:'Class 6'},
    {id:'wrong-class-roster',name:'No admission number',admissionNo:'',grade:'Class 6'},
  ],
};

function migration(name) {
  return readFileSync(join(__dirname,'..','supabase','migrations',name+'.sql'),'utf8');
}
function definition(file,name) {
  const sql=migration(file);
  const start=sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}
const deny=(promise,code)=>assert.rejects(promise,error=>error.code===code);

async function check() {
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);'+
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);'+
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);'+
      'create table public.academyos_attendance_entries(student_id text,period_id uuid);');
    const family=migration('20261126001046_connected_family_portals');
    await db.exec(family.slice(0,family.indexOf('create function public.academyos_add_family_link('))+'commit;');
    await db.exec(definition('20261126021900_shared_approvals','academyos_approval_campuses'));
    await db.exec(definition('20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'));
    await db.exec('revoke all on function public.academyos_school_calendar_staff_scope(uuid,integer,uuid,text,boolean) from public,anon,authenticated,service_role;');
    await db.exec(migration('20261204070000_student_master_register'));
    const otherRoster={...roster,students:[{id:'foreign',name:'Foreign student',admissionNo:'F-1',grade:'Class 6'}],
      classes:[{...roster.classes[0],studentIds:['foreign']}]};
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$5)',
      [school,otherSchool,office,roster,otherRoster]);
    for (const [id,actor] of members) {
      const email=id+'@example.test';
      await db.query('insert into auth.users values($1,$2,now())',[actor,email]);
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,id,actor,email]);
    }
    await db.query("insert into public.academyos_invitations values($1,'office',$2,'office@example.test','accepted')",[otherSchool,office]);
    for (let index=0;index<24;index++) {
      roster.students.push({id:'bulk-'+index,name:'Batch pupil '+String(index).padStart(2,'0'),admissionNo:'B-'+index,grade:'Class 6'});
      roster.classes[0].studentIds.push('bulk-'+index);
    }
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[school,roster]);
    await db.query("insert into auth.users values($1,'guardian@example.test',now())",[guardian]);
    await db.query(
      'insert into public.academyos_family_links(id,workspace_id,student_id,role,email,user_id,accepted_at,consent_version,revoked_at)'+
      " values($1,$6,'enrolled','guardian','guardian@example.test',$7,now(),'v1',null),"+
      " ($2,$6,'enrolled','guardian','invite@example.test',null,null,null,null),"+
      " ($3,$6,'enrolled','guardian','revoked@example.test',null,null,null,now()),"+
      " ($4,$6,'enrolled','student','student@example.test',null,null,null,null),"+
      " ($5,$8,'enrolled','guardian','foreign-guardian@example.test',null,null,null,null)",
      [...[20,21,22,23,24].map(uuid),school,guardian,otherSchool],
    );

    const rpc=async(name,args)=>(await db.query(
      'select public.academyos_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args,
    )).rows[0].result;
    const read=({workspace=school,revision=1,as=office,member='office',student=null,exclude=null,q='',campus=null,page=0}={})=>
      rpc('read_student_register',[workspace,revision,as,member,student,exclude,q,campus,page]);
    const write=({workspace=school,revision=1,as=office,member='office',student='enrolled',action='set_sr',
        sr=null,previous=null,sibling=null})=>
      rpc('write_student_register',[workspace,revision,as,member,student,action,sr,previous,sibling]);
    await db.exec('set role authenticated');
    await deny(read(),'42501');
    await deny(write({sr:'SR-060'}),'42501');
    await db.exec('set role service_role');
    await deny(db.query('select * from public.academyos_student_sr_numbers'),'42501');
    await deny(db.query('select * from public.academyos_student_register_events'),'42501');
    await deny(read({as:teacher,member:'teacher'}),'42501');
    await deny(read({as:office,member:'admissions'}),'42501');
    assert.deepEqual(await read({as:noCampus,member:'unassigned'}),{campuses:[],students:[],hasMore:false});
    await deny(read({campus:'south'}),'42501');
    await deny(read({revision:2}),'40001');
    for (const student of ['sibling','ambiguous','foreign','unrostered','wrong-class-roster']) assert.equal(await read({student}),null);
    assert.equal((await read({student:'moved'})).campusId,'north');
    assert.equal((await read({student:'legacy'})).className,null);
    assert.equal((await read({student:'enrolled'})).className,'Class 6 A');
    const first=await read({q:'Batch'}),last=await read({q:'Batch',page:1});
    assert.equal(first.students.length,20);
    assert.equal(first.hasMore,true);
    assert.equal(last.students.length,4);
    assert.equal(last.hasMore,false);
    assert.equal(new Set([...first.students,...last.students].map(s=>s.id)).size,24);
    assert.equal((await read({q:'A-60'})).students[0].name,'Riya Shah');
    assert.deepEqual((await read({student:'enrolled'})).guardians,[
      {email:'guardian@example.test',status:'linked'},{email:'invite@example.test',status:'invited'},
    ]);

    await write({sr:'SR-060'});
    await write({sr:'SR-060'});
    await deny(write({sr:'Other SR'}),'40001');
    await deny(write({student:'sibling',sr:'SR-061'}),'42501');
    await deny(write({student:'legacy',sr:'sr-060'}),'23505');
    await deny(write({student:'enrolled',sr:'x'.repeat(65),previous:'SR-060'}),'22023');
    await write({as:admissions,member:'admissions',sr:'SR-061',previous:'SR-060'});
    assert.equal((await read({q:'sr-061'})).students[0].id,'enrolled');
    await write({workspace:otherSchool,student:'foreign',sr:'sr-061'});

    await deny(write({action:'link_sibling',sibling:'enrolled'}),'22023');
    await deny(write({action:'link_sibling',sibling:'sibling'}),'42501');
    await deny(write({action:'link_sibling',sibling:'foreign'}),'42501');
    const byAdmissions={as:admissions,member:'admissions'};
    assert.deepEqual((await read({...byAdmissions,exclude:'enrolled',q:'Shah'})).students.map(s=>s.id),['sibling']);
    await write({...byAdmissions,action:'link_sibling',sibling:'sibling'});
    await write({...byAdmissions,student:'sibling',action:'link_sibling',sibling:'enrolled'});
    assert.deepEqual((await read({...byAdmissions,student:'enrolled'})).siblings.map(s=>s.id),['sibling']);
    assert.deepEqual((await read({...byAdmissions,student:'sibling'})).siblings.map(s=>s.id),['enrolled']);
    assert.deepEqual((await read({student:'enrolled'})).siblings,[]);
    assert.deepEqual((await read({...byAdmissions,exclude:'enrolled',q:'Shah'})).students,[]);
    await deny(write({action:'unlink_sibling',sibling:'sibling'}),'42501');
    await write({...byAdmissions,student:'sibling',action:'unlink_sibling',sibling:'enrolled'});
    assert.deepEqual((await read({...byAdmissions,student:'enrolled'})).siblings,[]);
    await db.exec('reset role');
    const events=(await db.query('select action,student_ids from public.academyos_student_register_events where workspace_id=$1',[school])).rows;
    assert.equal(events.filter(e=>e.action==='link_sibling').length,1);
    assert.equal(events.filter(e=>e.action==='unlink_sibling').length,1);
    assert.ok(events.some(e=>e.action==='view'&&e.student_ids.includes('sibling')));
    assert.ok(events.some(e=>e.action==='search'&&e.student_ids.length===20));
    assert.equal((await db.query('select count(*)::integer count from public.academyos_family_links')).rows[0].count,5);
    console.log('Campus and school scope, imported and enrolled students, guardian reuse, SR uniqueness and retries, symmetric siblings, and auditing passed.');

    await db.exec(migration('20261204100000_student_identifiers'));
    const listIds=({workspace=school,revision=1,as=office,member='office',student='enrolled'}={})=>
      rpc('read_student_identifiers',[workspace,revision,as,member,student]);
    const changeId=({workspace=school,revision=1,as=office,member='office',student='enrolled',
      kind='pen',session='',value='00123456789',expected=null}={})=>
      rpc('write_student_identifier',[workspace,revision,as,member,student,kind,session,value,expected]);
    await db.exec('set role authenticated');
    await deny(listIds(),'42501');
    await deny(changeId(),'42501');
    await db.exec('set role service_role');
    await deny(db.query('select identifier from public.academyos_student_identifiers'),'42501');
    await deny(listIds({student:'sibling'}),'42501');
    await deny(listIds({student:'foreign'}),'42501');
    await deny(listIds({as:teacher,member:'teacher'}),'42501');
    await deny(listIds({as:noCampus,member:'unassigned'}),'42501');
    await deny(changeId({student:'sibling'}),'42501');
    await deny(changeId({student:'foreign'}),'42501');
    await deny(changeId({revision:2}),'40001');
    assert.deepEqual(await listIds(),{records:[]});

    await deny(changeId({kind:'apaar',value:'12345'}),'22023');
    await deny(changeId({kind:'aadhaar',value:'000000000001'}),'22023');
    await deny(changeId({kind:'board_roll',value:'009A'}),'22023');
    await deny(changeId({kind:'pen',session:'Class 10'}),'22023');
    await changeId();
    await changeId();
    await deny(changeId({student:'legacy'}),'23505');
    await deny(changeId({as:admissions,member:'admissions',student:'sibling'}),'23505');
    await changeId({workspace:otherSchool,student:'foreign'});
    await changeId({kind:'apaar',value:'000000000002',as:admissions,member:'admissions'});
    await changeId({kind:'board_roll',session:'Class 10 March 2025',value:'009A'});
    const contest=await Promise.allSettled([
      changeId({kind:'board_roll',session:'Class 12 March 2026',value:'019B'}),
      changeId({kind:'board_roll',session:'CLASS 12 MARCH 2026',value:'029B'}),
    ]);
    assert.equal(contest.filter(item=>item.status==='fulfilled').length,1);
    assert.equal(contest.find(item=>item.status==='rejected').reason.code,'40001');
    const identifierRead = await listIds();
    assert.deepEqual(identifierRead.records.map(({kind})=>kind),['board_roll','board_roll','pen','apaar']);
    const board = identifierRead.records[0];
    assert.equal(board.value,'009A');
    await changeId({kind:'board_roll',session:board.session.toUpperCase(),value:'009Z',expected:board.revision});
    await deny(changeId({kind:'board_roll',session:board.session,value:null,expected:board.revision}),'40001');
    const updated = (await listIds()).records[0];
    assert.equal(updated.value,'009Z');
    assert.notEqual(updated.revision,board.revision);
    await changeId({kind:'board_roll',session:board.session,value:null,expected:updated.revision});
    await changeId({kind:'board_roll',session:board.session,value:null,expected:updated.revision});
    assert.equal((await listIds()).records.length,3);
    const ordinaryRead = await read({student:'enrolled'});
    assert.equal(Object.hasOwn(ordinaryRead,'identifiers'),false);
    assert.deepEqual((await read({q:'00123456789'})).students,[]);

    await db.exec('reset role');
    const identityEvents = (await db.query(
      "select * from public.academyos_student_register_events where workspace_id=$1 and action in ('read_identifiers','save_identifier','remove_identifier')",
      [school])).rows;
    assert.equal(identityEvents.filter(event=>event.action==='read_identifiers').length,4);
    assert.equal(identityEvents.filter(event=>event.action==='save_identifier').length,5);
    assert.deepEqual(identityEvents.filter(event=>event.action==='remove_identifier').map(event=>event.identifier_kind),['board_roll']);
    assert.ok(identityEvents.every(event=>event.student_ids.length===1&&event.student_ids[0]==='enrolled'&&event.actor_id));
    for (const value of ['00123456789','000000000002','009Z','Class 10 March 2025'])
      assert.equal(JSON.stringify(identityEvents).includes(value),false);
    console.log('Student identifier formats, per-session uniqueness, optional IDs, revisions, campus privacy and metadata-only audit passed.');

  } finally {
    await db.close();
  }
}

check().catch(error=>{console.error(error);process.exitCode=1});
