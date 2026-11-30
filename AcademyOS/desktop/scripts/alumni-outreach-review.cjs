const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const id = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const workspace=id(1), other=id(2), owner=id(3);
const users={north:id(4),south:id(5),teacher:id(6),multi:id(7),none:id(8)};
const role='Alumni & Outreach';
const config={
  members:Object.keys(users).map(member=>({
    id:member,email:member+'@test.example',status:'Active',role:['teacher','multi'].includes(member)?'Teacher':role,
  })),
  campuses:[
    {id:'north',name:'North',staffIds:['north','teacher','multi']},
    {id:'south',name:'South',staffIds:['south']},
  ],
  roleAssignments:[{memberId:'multi',userId:users.multi,roles:[role]}],
};
const person={name:'Asha Rao',batch:2019,email:'ASHA@test.example',phone:'',occupation:'Engineer',organisation:'',city:'Jaipur'};
const event=(title,status='scheduled',offset=86400000)=>({
  title,status,startsAt:new Date(Date.now()+offset).toISOString(),endsAt:new Date(Date.now()+offset+3600000).toISOString(),
  venue:'School hall',description:'',
});
const deny=(promise,code='42501')=>assert.rejects(promise,error=>error.code===code);

async function test(){
  const db=new PGlite();
  try{
    await db.exec([
      'create role anon; create role authenticated; create role service_role bypassrls;',
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);',
      'create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);',
    ].join('\n'));
    const approvals=readFileSync('supabase/migrations/20261126021900_shared_approvals.sql','utf8');
    const start=approvals.indexOf('create function public.academyos_approval_campuses(');
    assert.ok(start>=0);
    await db.exec(approvals.slice(start,approvals.indexOf('$$;',start)+3));
    await db.exec(readFileSync('supabase/migrations/20261202200000_alumni_outreach.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202210000_alumni_mentoring.sql','utf8'));

    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[workspace,other,owner,config]);
    for(const [member,actor] of Object.entries(users)){
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [workspace,other,actor,member,member+'@test.example']);
    }
    await db.exec('set role service_role');
    function rpc(name,args,{school=workspace,member='north',campus='north',actor=users[member],revision=1}={}){
      const params=[school,revision,actor,member,campus,...args];
      return db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params)
        .then(({rows})=>rows[0].result);
    }
    const read=(opts,view='directory',query='',page=0)=>rpc('read_alumni',[view,query,page],opts);
    const savePerson=(record,rev,data,opts,archive=false)=>rpc('save_alumni_person',[record,rev,data,archive],opts);
    const saveEvent=(record,rev,data,opts)=>rpc('save_alumni_event',[record,rev,data],opts);

    assert.deepEqual((await read({member:'none',campus:null})).campuses,[]);
    await deny(read({member:'teacher'}));
    await deny(read({actor:users.south}));
    await deny(read({campus:'south'}));
    await deny(savePerson(id(101),0,person,{campus:'south'}));
    await deny(saveEvent(id(201),0,event('Reunion'),{campus:'south'}));
    assert.equal((await read({member:'multi'})).campusId,'north');

    await savePerson(id(101),0,person);
    await savePerson(id(102),0,person,{member:'south',campus:'south'});
    await savePerson(id(103),0,person,{school:other});
    await deny(savePerson(id(104),0,{...person,email:'asha@Test.Example'}), '23505');
    const directory=await read(undefined,'directory','2019');
    assert.equal(directory.counts.alumni,1);
    assert.deepEqual(directory.people.map(row=>row.email),['asha@test.example']);
    assert.equal(directory.people[0].id,id(101));
    assert.equal((await read(undefined,'directory','%')).people.length,0);
    await deny(savePerson(id(102),1,person),'40001');
    await deny(savePerson(id(103),1,person),'40001');
    await savePerson(id(101),1,{...person,occupation:'Researcher'});
    await deny(savePerson(id(101),1,person),'40001');
    assert.equal((await read()).people[0].occupation,'Researcher');
    await savePerson(id(101),2,{},undefined,true);
    assert.equal((await read()).counts.alumni,0);

    const reunion=event('Reunion');
    await saveEvent(id(201),0,reunion);
    await saveEvent(id(202),0,event('Workshop','scheduled',172800000));
    await saveEvent(id(203),0,event('Past meeting','scheduled',-86400000));
    await saveEvent(id(204),0,event('Cancelled reunion','cancelled'));
    await saveEvent(id(205),0,event('Completed event','completed'));
    await saveEvent(id(206),0,event('South reunion'),{member:'south',campus:'south'});
    await saveEvent(id(207),0,event('Other school reunion'),{school:other});
    await deny(saveEvent(id(206),1,reunion),'40001');
    await deny(saveEvent(id(207),1,reunion),'40001');
    await deny(saveEvent(id(208),0,{...reunion,endsAt:reunion.startsAt}),'23514');
    const schedule=await read(undefined,'events');
    assert.equal(schedule.events.length,5);
    assert.equal(schedule.counts.upcoming,2);
    assert.deepEqual(schedule.upcoming.map(row=>row.title),['Reunion','Workshop']);
    await saveEvent(id(201),1,{...reunion,status:'cancelled'});
    assert.deepEqual((await read()).upcoming.map(row=>row.title),['Workshop']);
    assert.equal((await read(undefined,'events','Cancelled')).events.length,1);

    for(let i=0;i<25;i++) await savePerson(id(300+i),0,{...person,name:'Alumnus '+i,email:''});
    assert.equal((await read()).people.length,24);
    assert.equal((await read()).hasMore,true);
    assert.equal((await read(undefined,'directory','',1)).people.length,1);
    const mentoring=(opts,status='all',page=0)=>rpc('read_alumni_mentoring',[status,page],opts);
    const mentors=(opts,query='',page=0)=>rpc('find_alumni_mentors',[query,page],opts);
    const saveMentoring=(request,revision,status='requested',mentor=null,opts,topic='Career conversation')=>
      rpc('save_alumni_mentoring',[request,revision,'Class 11',topic,'Discuss engineering pathways.',status,mentor],opts);
    const request=id(500);
    assert.deepEqual((await mentoring()).counts,{waiting:0,active:0});
    const search=await mentors(undefined,'Engineer');
    assert.equal(search.mentors.length,12);
    assert.equal(search.hasMore,true);
    assert.deepEqual(Object.keys(search.mentors[0]).sort(),['batch','id','name','occupation']);
    assert.equal((await mentors(undefined,'Engineer',2)).mentors.length,1);
    assert.deepEqual((await mentors(undefined,'Asha')).mentors,[]);
    assert.equal((await mentors(undefined,'2019')).mentors.length,12);
    assert.deepEqual((await mentors(undefined,'%')).mentors,[]);
    await deny(mentors(undefined,'',-1),'22023');
    await deny(mentoring(undefined,'missing'),'22023');
    await deny(mentoring({member:'teacher'}));
    await deny(mentors({member:'none'}));
    await deny(mentoring({actor:users.south}));
    await deny(mentoring({campus:'south'}));
    await deny(mentors({campus:'south'}));
    await deny(saveMentoring(request,0,'requested',null,{campus:'south'}));
    assert.deepEqual((await mentoring({member:'multi'})).requests,[]);

    await saveMentoring(request,0);
    await saveMentoring(request,0);
    assert.equal((await mentoring()).requests.length,1);
    assert.deepEqual((await mentoring()).counts,{waiting:1,active:0});
    await saveMentoring(id(501),0,'requested',null,{member:'south',campus:'south'});
    await saveMentoring(id(502),0,'requested',null,{school:other});
    await deny(saveMentoring(id(501),1),'40001');
    await deny(saveMentoring(id(502),1),'40001');
    await deny(saveMentoring(request,1,'matched'),'22023');
    await deny(saveMentoring(request,1,'matched',id(102)),'22023');
    await deny(saveMentoring(request,1,'matched',id(103)),'22023');
    await deny(saveMentoring(request,1,'matched',id(101)),'22023');
    await saveMentoring(request,1,'matched',id(300));
    const matched=(await mentoring(undefined,'matched')).requests[0];
    assert.equal(matched.status,'matched');
    assert.equal(matched.mentor.id,id(300));
    assert.equal(matched.mentor.name,'Alumnus 0');
    assert.deepEqual((await mentoring()).counts,{waiting:0,active:1});
    await deny(saveMentoring(request,1,'in_progress',id(300)),'40001');
    await saveMentoring(request,2,'in_progress',id(300));
    await savePerson(id(300),1,{},undefined,true);
    assert.equal((await mentoring(undefined,'in_progress')).requests[0].mentor.archived,true);
    await deny(saveMentoring(request,3,'matched',id(300)),'22023');
    await saveMentoring(request,3,'completed',id(300));
    assert.equal((await mentoring(undefined,'completed')).requests[0].mentor.archived,true);
    assert.deepEqual((await mentoring()).counts,{waiting:0,active:0});
    assert.deepEqual((await mentoring(undefined,'requested')).requests,[]);
    await saveMentoring(id(503),0,'requested');
    await saveMentoring(id(503),1,'cancelled');
    assert.equal((await mentoring(undefined,'cancelled')).requests[0].mentor,null);
    for(let i=0;i<25;i++) await saveMentoring(id(600+i),0);
    assert.equal((await mentoring(undefined,'requested')).hasMore,true);
    assert.equal((await mentoring(undefined,'requested',1)).requests.length,1);

    await deny(db.query('select * from public.academyos_alumni_mentoring_requests'));
    await deny(db.query('select * from public.academyos_alumni_people'));
    await deny(db.query('select * from public.academyos_alumni_events'));
    for(const deniedRole of ['anon','authenticated']){
      await db.exec('reset role; set role '+deniedRole);
      await deny(read());
      await deny(mentoring());
      await deny(mentors());
      await deny(saveMentoring(request,4,'cancelled'));
    }
    await db.exec('reset role');
    await deny(db.query(
      'update public.academyos_alumni_mentoring_requests set mentor_id=$2 where id=$1',[request,id(102)]),'23503');
    config.campuses[0].staffIds=config.campuses[0].staffIds.filter(member=>member!=='north');
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[workspace,config]);
    await db.exec('set role service_role');
    await deny(read(), '40001');
    await deny(read({revision:2}));
    await deny(mentoring(), '40001');
    await deny(mentoring({revision:2}));
    await deny(mentors({revision:2}));
    await deny(saveMentoring(request,4,'cancelled',null,{revision:2}));
    console.log('Alumni directory, events, mentoring lifecycle, pagination and access checks passed.');
  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
