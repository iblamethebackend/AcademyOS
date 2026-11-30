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
    await deny(db.query('select * from public.academyos_alumni_people'));
    await deny(db.query('select * from public.academyos_alumni_events'));
    for(const deniedRole of ['anon','authenticated']){
      await db.exec('reset role; set role '+deniedRole);
      await deny(read());
    }
    await db.exec('reset role');
    config.campuses[0].staffIds=config.campuses[0].staffIds.filter(member=>member!=='north');
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[workspace,config]);
    await db.exec('set role service_role');
    await deny(read(), '40001');
    await deny(read({revision:2}));
    console.log('Alumni directory, event lifecycle, pagination, and access checks passed.');
  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
