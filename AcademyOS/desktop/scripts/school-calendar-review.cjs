const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [northSchool,otherSchool,director,teacher,principal,office,owner,otherDirector,parent,student]=
  Array.from({length:10},(_,i)=>uuid(i+1));
const [northLink,southLink,studentLink,pendingLink]=[11,12,13,14].map(uuid);
const [whole,north,south,meeting,localMeeting,foreign,nextMonth,invalid]=[21,22,23,24,25,26,27,28].map(uuid);
const email='parent@example.test';
const state={
  academic:{name:'2026–27',start:'2026-06-01',end:'2027-03-31',
    holidays:[{id:'h1',date:'2026-12-25',name:'Winter holiday'},{id:'h2',date:'2027-01-26',name:'Republic Day'}]},
  members:[
    {id:'director',email:'director@example.test',role:'Director',status:'Active'},
    {id:'teacher',email:'teacher@example.test',role:'Teacher',status:'Active'},
    {id:'principal',email:'principal@example.test',role:'Principal',status:'Active'},
    {id:'office',email:'office@example.test',role:'Front office',status:'Active'},
    {id:'owner',email:'owner@example.test',role:'School Admin',status:'Active'},
  ],
  campuses:[
    {id:'north',name:'North campus',staffIds:['teacher'],studentIds:['nina','kai']},
    {id:'south',name:'South campus',inChargeId:'principal',studentIds:[]},
  ],
  students:[{id:'nina',grade:'6'},{id:'kai',grade:'7'}],
  classes:[{id:'7a',campusId:'south',studentIds:['kai']}],
};

function definition(file,name){
  const sql=readFileSync('supabase/migrations/'+file,'utf8');
  const start=sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}

async function test(){
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);
      create table public.academyos_family_links(
        id uuid primary key,workspace_id uuid,student_id text,user_id uuid,email text,role text,accepted_at timestamptz,revoked_at timestamptz
      );
    `);
    for(const name of ['academyos_approval_member','academyos_approval_campuses'])
      await db.exec(definition('20261126021900_shared_approvals.sql',name));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    await db.exec(readFileSync('supabase/migrations/20261203120000_shared_school_calendar.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[northSchool,otherSchool,owner,state]);
    for(const [id,member,workspace] of [[director,'director',northSchool],[teacher,'teacher',northSchool],
      [principal,'principal',northSchool],[office,'office',northSchool],[otherDirector,'director',otherSchool]]){
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[workspace,member,id,member+'@example.test']);
    }
    await db.query(`insert into public.academyos_family_links values
      ($1,$5,'nina',$6,$8,'guardian',now(),null),($2,$5,'kai',$6,$8,'guardian',now(),null),
      ($3,$5,'kai',$7,'student@example.test','student',now(),null),
      ($4,$5,'nina',$6,$8,'guardian',null,null)`,[northLink,southLink,studentLink,pendingLink,northSchool,parent,student,email]);
    await db.exec('set role service_role');

    const rpc=(name,params)=>db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params)
      .then(({rows})=>rows[0].result);
    const month='2026-12-01';
    const scope=({workspace=northSchool,revision=1,user=director,member='director'}={})=>[workspace,revision,user,member];
    const staff=(options,manage=false,on=month)=>rpc('read_staff_school_calendar',[...scope(options),manage,on]);
    const family=(link,{user=parent,mail=email,revision=1,on=month}={})=>rpc('read_family_school_calendar',[link,user,mail,revision,on]);
    const save=(id,values={},options,revision=0)=>rpc('change_school_calendar_event',[
      ...scope(options),id,'save',revision,{title:'School assembly',kind:'event',campusId:null,date:'2026-12-04',
        startsAt:null,endsAt:null,location:'',details:'',...values},
    ]);
    const cancel=(id,revision,options)=>rpc('change_school_calendar_event',[...scope(options),id,'cancel',revision,null]);
    const ids=result=>result.events.map(event=>event.id);
    const deny=(promise,code)=>assert.rejects(promise,error=>error.code===code);
    const northStaff={user:teacher,member:'teacher'},southStaff={user:principal,member:'principal'};
    const visitor={user:parent,member:'teacher'},setupOwner={user:owner,member:'owner'};
    const foreignScope={workspace:otherSchool,user:otherDirector};
    const southStudent={user:student,mail:'student@example.test'};

    await deny(save(invalid,{},northStaff),'42501');
    await deny(save(invalid,{campusId:'missing'}),'22023');
    await deny(save(invalid,{startsAt:'12:00',endsAt:'11:00'}),'22023');
    await deny(save(invalid,{startsAt:'12:00'}),'22023');
    await deny(save(invalid,{kind:'secret'}),'22023');
    await deny(staff(visitor),'42501');
    await deny(staff(setupOwner),'42501');
    await deny(staff(northStaff,true),'42501');
    await deny(staff({revision:0},true),'40001');
    await deny(staff({},true,'2026-12-02'),'22023');

    await save(whole);
    await save(whole);
    await deny(save(whole,{title:'Changed replay'}),'40001');
    await save(north,{title:'North open house',campusId:'north',date:'2026-12-05'});
    await save(south,{title:'South open house',campusId:'south',date:'2026-12-06'});
    await save(meeting,{title:'Staff planning',kind:'staff_meeting',date:'2026-12-07',startsAt:'09:00',endsAt:'09:45',location:'Conference room'});
    await save(localMeeting,{title:'South staff briefing',kind:'staff_meeting',campusId:'south',date:'2026-12-09'});
    await save(foreign,{},foreignScope);
    await save(nextMonth,{title:'Sports day',date:'2027-01-03'});
    const directorMonth=await staff({},true);
    assert.deepEqual(ids(directorMonth),[whole,north,south,meeting,localMeeting]);
    assert.deepEqual(directorMonth.academic,{name:'2026–27',start:'2026-06-01',end:'2027-03-31'});
    assert.deepEqual(directorMonth.holidays,[{id:'h1',date:'2026-12-25',name:'Winter holiday'}]);
    assert.deepEqual(directorMonth.campuses.map(campus=>campus.id),['north','south']);
    assert.deepEqual(ids(await staff(northStaff)),[whole,north,meeting]);
    assert.deepEqual(ids(await staff(southStaff)),[whole,south,meeting,localMeeting]);
    assert.deepEqual(ids(await staff({user:office,member:'office'})),[whole,meeting]);
    assert.deepEqual(ids(await staff(foreignScope,true)),[foreign]);
    const january=await staff(northStaff,false,'2027-01-01');
    assert.deepEqual(ids(january),[nextMonth]);
    assert.equal(january.holidays[0].name,'Republic Day');
    assert.deepEqual(ids(await family(northLink)),[whole,north]);
    assert.deepEqual(ids(await family(southLink)),[whole,south]);
    assert.deepEqual(ids(await family(studentLink,southStudent)),[whole,south]);
    assert.deepEqual((await family(southLink)).campuses,[]);
    assert.equal(await family(pendingLink),null);
    assert.equal(await family(studentLink),null);
    assert.equal(await family(northLink,{mail:'invalid@example.test'}),null);
    assert.equal(await family(northLink,{revision:0}),null);
    await deny(cancel(north,1,foreignScope),'42501');
    await deny(cancel(north,1,southStaff),'42501');

    await save(north,{title:'Moved open house',campusId:'south',date:'2026-12-05'},undefined,1);
    await deny(save(north,{},undefined,1),'40001');
    assert.deepEqual(ids(await family(northLink)),[whole]);
    assert.deepEqual(ids(await family(southLink)),[whole,north,south]);
    assert.equal((await family(southLink)).events.find(event=>event.id===north).revision,2);
    await cancel(north,2);
    await cancel(north,2);
    assert.deepEqual(ids(await family(southLink)),[whole,south]);
    await deny(save(north,{},undefined,3),'40001');
    await deny(db.query('select * from public.academyos_school_calendar_events'),'42501');

    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[northLink]);
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and user_id=$2",[northSchool,teacher]);
    await db.exec('set role service_role');
    assert.equal(await family(northLink),null);
    await deny(staff(northStaff),'42501');
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(staff({},true),'42501');
      await deny(family(southLink),'42501');
      await deny(save(invalid),'42501');
    }
    console.log('Academic dates, holiday reuse, staff and family campus scopes, Director edits and cancellations, and database privileges passed.');
  } finally {await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
