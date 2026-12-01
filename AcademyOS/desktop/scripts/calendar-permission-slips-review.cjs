const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,otherSchool,owner,director,teacher,parent,secondParent,student,unverified,
  ninaLink,kaiLink,secondLink,studentLink,unverifiedLink,pendingLink,foreignLink] =
  Array.from({length:16},(_,i)=>uuid(i+1));
const email='parent@example.test';
const otherEmail='second@example.test';
const config={
  school:{timezone:'UTC'},
  brand:{parentPortal:true},
  members:[
    {id:'director',name:'Director',email:'director@example.test',role:'Director',status:'Active'},
    {id:'teacher',name:'Teacher',email:'teacher@example.test',role:'Teacher',status:'Active'},
  ],
  campuses:[{id:'north',name:'North campus'},{id:'south',name:'South campus'}],
  classes:[
    {id:'6a',grade:'Class 6',section:'A',campusId:'north',studentIds:['nina','sam']},
    {id:'6b',grade:'Class 6',section:'B',campusId:'north',studentIds:['kai']},
    {id:'7a',grade:'Class 7',section:'A',campusId:'south',studentIds:['uma']},
  ],
  students:['nina','sam','kai','uma'].map((id,index)=>({id,name:id,admissionNo:'A'+(index+1)})),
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

const reject=(promise,code,message)=>assert.rejects(promise,error=>error.code===code&&(!message||message.test(error.message)));

async function check() {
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
    await db.exec(definition('20261126021900_shared_approvals','academyos_approval_member'));
    await db.exec(migration('20261203120000_shared_school_calendar'));
    for(const name of ['academyos_ptm_local_now','academyos_ptm_family_scope'])
      await db.exec(definition('20261203140000_parent_teacher_meetings',name));
    for(const name of ['academyos_student_leave_class','academyos_student_leave_guardian_scope'])
      await db.exec(definition('20261203160000_student_leave_requests',name));
    await db.exec(migration('20261203180000_calendar_permission_slips'));
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',[school,otherSchool,owner,config]);
    await db.query("insert into public.academyos_invitations values ($1,'director',$2,'director@example.test','accepted'),"+
      "($1,'teacher',$3,'teacher@example.test','accepted'),($4,'director',$2,'director@example.test','accepted')",
      [school,director,teacher,otherSchool]);
    await db.query("insert into auth.users values ($1,$5,now()),($2,$6,now()),($3,'student@example.test',now()),"+
      "($4,'unverified@example.test',null)",[parent,secondParent,student,unverified,email,otherEmail]);
    await db.query("insert into public.academyos_family_links values "+
      "($1,$8,'nina',$10,$14,'guardian',now(),null),($2,$8,'kai',$10,$14,'guardian',now(),null),"+
      "($3,$8,'nina',$11,$15,'guardian',now(),null),($4,$8,'nina',$12,'student@example.test','student',now(),null),"+
      "($5,$8,'nina',$13,'unverified@example.test','guardian',now(),null),($6,$8,'nina',$10,$14,'guardian',null,null),"+
      "($7,$9,'nina',$10,$14,'guardian',now(),null)",
      [ninaLink,kaiLink,secondLink,studentLink,unverifiedLink,pendingLink,foreignLink,school,otherSchool,parent,secondParent,
        student,unverified,email,otherEmail]);
    const dates=(await db.query("select (current_date+14)::text as date,(current_date+9)::text as due,"+
      "(current_date-1)::text as past,(current_date+15)::text as later")).rows[0];

    await db.exec('set role service_role');
    const rpc=async(name,args)=>{
      const placeholders=args.map((_,i)=>'$'+(i+1)).join(',');
      const {rows}=await db.query('select public.academyos_'+name+'('+placeholders+') as result',args);
      return rows[0].result;
    };
    const staff=[school,1,director,'director'];
    const visitor=[school,1,teacher,'teacher'];
    const nina=[ninaLink,parent,email,1];
    const kai=[kaiLink,parent,email,1];
    const second=[secondLink,secondParent,otherEmail,1];
    const outsider=[foreignLink,parent,email,1];
    const event=(id,scope=staff,{kind='event',campus='north',date=dates.date,expected=0,title='Museum visit'}={})=>
      rpc('change_school_calendar_event',[...scope,uuid(id),'save',expected,{title,kind,campusId:campus,date,
        startsAt:null,endsAt:null,location:'Museum',details:''}]);
    const save=(id,classes=['6a'],{scope=staff,eventRevision=1,expected=0,text='Bring a lunch.',due=dates.due}={})=>
      rpc('save_calendar_permission_slip',[...scope,uuid(id),eventRevision,expected,classes,text,due]);
    const register=(id,status='pending',scope=staff)=>rpc('read_calendar_permission_register',[...scope,uuid(id),status,0]);
    const read=scope=>rpc('read_family_calendar_permission_slips',[...scope,0]);
    const respond=(scope,id,decision,{eventRevision=1,slipRevision=1,responseRevision=0}={})=>
      rpc('respond_calendar_permission_slip',[...scope,uuid(id),eventRevision,slipRevision,responseRevision,decision]);

    await event(41);
    await event(42,staff,{kind:'staff_meeting'});
    await event(43,[otherSchool,1,director,'director']);
    await event(44,staff,{campus:null,title:'School activity'});
    await event(45,staff,{date:dates.past});
    assert.deepEqual((await register(41)).classes.map(item=>item.id),['6a','6b']);
    assert.equal((await register(45)).canEdit,false);
    await reject(save(41,['7a']),'22023',/campus/);
    await reject(save(41,['6a','6a']),'22023');
    await reject(save(41,['6a'],{due:dates.past}),'22023');
    await reject(save(42),'42501');
    await reject(save(43),'42501');
    await reject(register(41,'all',visitor),'42501');
    await reject(save(41,['6a'],{scope:visitor}),'42501');

    await save(41);
    await save(41);
    assert.equal((await register(41)).slip.revision,1);
    assert.deepEqual((await register(41)).counts,{pending:2,approved:0,declined:0});
    assert.deepEqual((await register(41)).records.map(item=>item.name),['nina','sam']);
    await save(44,['6b','7a']);
    assert.deepEqual((await read(nina)).records.map(item=>item.id),[uuid(41)]);
    assert.deepEqual((await read(kai)).records.map(item=>item.id),[uuid(44)]);
    assert.deepEqual((await read(outsider)).records,[]);
    await reject(read([studentLink,student,'student@example.test',1]),'42501');
    await reject(read([unverifiedLink,unverified,'unverified@example.test',1]),'42501');
    await reject(read([pendingLink,parent,email,1]),'42501');
    await reject(respond(kai,41,'approved'),'42501');
    await reject(respond(outsider,41,'approved'),'42501');

    await respond(nina,41,'approved');
    await respond(nina,41,'approved');
    assert.equal((await read(second)).records[0].responseRevision,1);
    await reject(respond(second,41,'declined'),'40001');
    assert.deepEqual((await register(41)).counts,{pending:1,approved:1,declined:0});
    assert.deepEqual((await register(41)).records.map(item=>item.name),['sam']);
    await respond(second,41,'declined',{responseRevision:1});
    assert.equal((await read(nina)).records[0].status,'declined');
    assert.deepEqual((await register(41,'declined')).records.map(item=>item.name),['nina']);
    await respond(kai,44,'approved');
    assert.equal((await read(kai)).records[0].status,'approved');

    await save(41,['6a'],{expected:1,text:'Bring lunch and a water bottle.'});
    assert.equal((await read(nina)).records[0].status,'pending');
    await reject(respond(nina,41,'approved'),'40001');
    await respond(nina,41,'approved',{slipRevision:2});
    await event(41,staff,{expected:1,date:dates.later});
    assert.equal((await read(nina)).records[0].status,'pending');
    await reject(respond(nina,41,'declined',{slipRevision:2}),'40001');
    await respond(nina,41,'approved',{eventRevision:2,slipRevision:2});

    await db.exec('reset role');
    await db.query("update public.academyos_calendar_permission_slips set due_on=$2 where event_id=$1",[uuid(41),dates.past]);
    await db.exec('set role service_role');
    assert.equal((await read(nina)).records[0].canRespond,false);
    await reject(respond(nina,41,'declined',{eventRevision:2,slipRevision:2,responseRevision:1}),'22023',/closed/);
    await rpc('change_school_calendar_event',[...staff,uuid(41),'cancel',2,null]);
    assert.deepEqual((await read(nina)).records,[]);
    await reject(register(41),'42501');

    await reject(db.query('select * from public.academyos_calendar_permission_responses'),'42501');
    await db.exec('set role authenticated');
    await reject(read(nina),'42501');
    await reject(register(44),'42501');
    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[kaiLink]);
    await db.exec('set role service_role');
    await reject(read(kai),'42501');
    console.log('Calendar permission slips passed class and campus scoping, verified family links, deadlines, revisions and response counts.');
  } finally {await db.close()}
}
check().catch(error=>{console.error(error);process.exitCode=1});
