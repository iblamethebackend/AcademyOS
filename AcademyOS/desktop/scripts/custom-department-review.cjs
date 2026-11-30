const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const school=uuid(1),other=uuid(2),owner=uuid(3);
const actors={north:uuid(4),south:uuid(5),otherDept:uuid(6),noCampus:uuid(7),pending:uuid(8)};
const mainDept={id:'activities',name:'Activity office',templateId:'custom',customTools:{register:'Equipment',requests:'Service requests'}};
const config={
  members:[
    ...Object.keys(actors).map(id=>({id,role:'Department staff',status:id==='pending'?'Invited':'Active',
      email:id+'@test.example',departmentId:id==='otherDept'?'office':'activities'})),
    {id:'owner',role:'School Admin',status:'Active',email:'owner@test.example',departmentId:'activities'},
  ],
  campuses:[
    {id:'north',name:'North',staffIds:['north','otherDept','owner','pending']},
    {id:'south',name:'South',inChargeId:'south'},
  ],
  departments:[mainDept,{id:'office',name:'Office',templateId:'custom',customTools:{register:'Equipment'}}],
};
const deny=(action,code='42501')=>assert.rejects(action,error=>error.code===code);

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
    await db.exec(readFileSync('supabase/migrations/20261202220000_custom_department_tools.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,other,owner,config]);
    for(const [member,actor] of Object.entries(actors)){
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,other,actor,member,member.toLowerCase()+'@test.example']);
    }
    async function setConfig(value,revision){
      await db.exec('reset role');
      await db.query('update public.academyos_workspaces set configuration=$2,revision=$3 where id=$1',[school,value,revision]);
      await db.exec('set role service_role');
    }
    await db.exec('set role service_role');
    function rpc(name,args,{workspace=school,member='north',campus='north',actor=actors[member],revision=1}={}){
      const params=[workspace,revision,actor,member,campus,...args];
      return db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params)
        .then(({rows})=>rows[0].result);
    }
    const read=(opts,tool=null,query='',page=0)=>rpc('read_custom_department',[tool,query,page],opts);
    const save=(id,expected,{tool='register',status='active',title='Projector',ref='AV-01',notes='Test note',dueOn=null}={},opts)=>
      rpc('save_custom_department_record',[tool,id,expected,title,ref,notes,status,dueOn],opts);
    const record=uuid(100),request=uuid(101),southRecord=uuid(102),otherDeptRecord=uuid(103),otherSchoolRecord=uuid(104);
    const ownerOnly={member:'owner',actor:owner};
    assert.equal((await read({campus:null})).campusId,'north');
    assert.deepEqual((await read({member:'noCampus',campus:null})).records,[]);
    await deny(read({campus:'south'}));
    await deny(read({member:'pending'}));
    await deny(read({actor:actors.south}));
    await deny(read(ownerOnly));
    await deny(read({member:'otherDept'},'requests'));
    await deny(save(record,0,{},ownerOnly));
    await deny(save(record,0,{},{campus:'south'}));
    await deny(save(record,0,{status:'resolved'}),'22023');
    await deny(save(record,0,{dueOn:'2027-01-10'}),'22023');
    await deny(save(record,0,{tool:'requests',status:'new',dueOn:'2200-01-01'}),'22023');
    await save(record,0);
    await save(record,0);
    await save(southRecord,0,{title:'South projector'},{member:'south',campus:'south'});
    await save(otherDeptRecord,0,{title:'Office projector'},{member:'otherDept'});
    await save(otherSchoolRecord,0,{title:'Other school projector'},{workspace:other});
    assert.deepEqual((await read(undefined,'register','av-01')).records.map(row=>row.id),[record]);
    assert.deepEqual((await read(undefined,'register','%')).records,[]);
    assert.deepEqual((await read({member:'otherDept'})).records.map(row=>row.id),[otherDeptRecord]);
    for(const id of [southRecord,otherDeptRecord,otherSchoolRecord])await deny(save(id,1),'40001');
    await save(record,1,{status:'archived'});
    assert.equal((await read()).counts.active,0);
    await deny(save(record,1),'40001');
    const draft={tool:'requests',status:'new',title:'Repair projector',dueOn:'2027-01-10'};
    await save(request,0,draft);
    assert.equal((await read(undefined,'requests')).records[0].dueOn,'2027-01-10');
    assert.equal((await read()).counts.open,1);
    await deny(save(request,1),'40001');
    await save(request,1,{...draft,status:'in_progress'});
    await save(request,2,{...draft,status:'resolved'});
    assert.equal((await read()).counts.open,0);
    assert.equal((await read(undefined,'requests')).records[0].status,'resolved');
    for(let n=0;n<24;n++)await save(uuid(200+n),0);
    assert.equal((await read()).records.length,24);
    assert.equal((await read()).hasMore,true);
    assert.equal((await read(undefined,null,'',1)).records.length,1);

    await deny(db.query('select * from public.academyos_custom_department_records'));
    for(const deniedRole of ['anon','authenticated']){
      await db.exec('reset role; set role '+deniedRole);
      await deny(read());await deny(save(record,2));
    }
    await db.exec('reset role; set role service_role');
    const locks=actor=>db.query('select public.academyos_custom_department_locks($1,$2) as locks',[school,actor])
      .then(result=>result.rows[0].locks);
    assert.deepEqual((await locks(owner)).sort(),['activities','office']);
    assert.deepEqual(await locks(actors.north),[]);

    const disabled=structuredClone(config);
    delete disabled.departments[0].customTools.requests;
    await setConfig(disabled,2);
    await deny(read(), '40001');
    await deny(read({revision:2},'requests'));
    await deny(save(request,3,draft,{revision:2}));
    await setConfig(config,3);
    assert.equal((await read({revision:3},'requests')).records[0].status,'resolved');

    const protectedSetup=structuredClone(config);
    protectedSetup.departments=protectedSetup.departments.filter(item=>item.id!=='activities');
    await deny(setConfig(protectedSetup,4),'P0001');
    protectedSetup.departments=config.departments;
    protectedSetup.campuses=protectedSetup.campuses.filter(item=>item.id!=='north');
    await deny(setConfig(protectedSetup,4),'P0001');
    const revoked=structuredClone(config);
    revoked.campuses[0].staffIds=revoked.campuses[0].staffIds.filter(id=>id!=='north');
    await setConfig(revoked,4);
    await deny(read({revision:4}));
    const reassigned=structuredClone(config);
    delete reassigned.members[0].departmentId;
    await setConfig(reassigned,5);
    await deny(read({revision:5}));
    reassigned.roleAssignments=[{memberId:'owner',userId:owner,roles:['Department staff']}];
    await setConfig(reassigned,6);
    assert.equal((await read({...ownerOnly,revision:6})).department,'Activity office');
    console.log('Custom department lifecycle, assignment enforcement, owner separation, revision checks and data preservation passed.');
  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
