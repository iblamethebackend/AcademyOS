const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,foreign,owner,northOffice,southOffice,bothOffice,noCampus,teacher]=Array.from({length:8},(_,i)=>uuid(i+1));
const members=[
  ['north-office',northOffice,'Front office'],['south-office',southOffice,'Front office'],
  ['both-office',bothOffice,'Front office'],['unassigned',noCampus,'Front office'],['teacher',teacher,'Teacher'],
];
const config={
  school:{timezone:'Asia/Kolkata'},
  members:members.map(([id,,role])=>({id,role,email:id+'@example.test',name:id,status:'Active'})),
  campuses:[
    {id:'north',name:'North campus',staffIds:['north-office','both-office','teacher']},
    {id:'south',name:'South campus',inChargeId:'south-office',staffIds:['both-office']},
  ],
};

function migration(file) {return readFileSync(join(__dirname,'..','supabase','migrations',file+'.sql'),'utf8')}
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
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;'+
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);'+
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);');
    for(const [file,name] of [
      ['20261126021900_shared_approvals','academyos_approval_campuses'],
      ['20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'],
      ['20261203140000_parent_teacher_meetings','academyos_ptm_local_now'],
      ['20261203190000_authorised_pickup','academyos_pickup_office_scope'],
      ['20261203200000_front_office_visitors','academyos_visitor_campuses'],
    ]) await db.exec(definition(file,name));
    await db.exec(migration('20261203210000_front_office_mail_register'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,foreign,owner,config]);
    for(const [member,actor] of members)
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,foreign,member,actor,member+'@example.test']);
    const dates=(await db.query("select d::text today,(d-3)::text mail,(d-1)::text past,(d+3)::text future,(d-4)::text earlier "+
      "from (select (now() at time zone 'Asia/Kolkata')::date d) t")).rows[0];

    const rpc=async(name,args)=>{
      const params=args.map((_,i)=>'$'+(i+1)).join(',');
      return (await db.query('select public.academyos_'+name+'('+params+') as result',args)).rows[0].result;
    };
    const north=[school,1,northOffice,'north-office'];
    const south=[school,1,southOffice,'south-office'];
    const both=[school,1,bothOffice,'both-office'];
    const other=[foreign,1,northOffice,'north-office'];
    const read=(scope,{campus=null,direction='all',followUp='all',query='',page=0}={})=>
      rpc('read_front_office_mail',[...scope,campus,direction,followUp,query,page]);
    const write=(scope,campus,id,action,expected,values=null)=>
      rpc('change_front_office_mail',[...scope,campus,uuid(id),action,expected,values]);
    const incoming={direction:'inward',reference:' REF_01% ',correspondent:'City Library',
      subject:'Book exhibition invite',date:dates.mail,followUpDueOn:dates.past,followUpNote:'Confirm headcount'};
    const outgoing={direction:'dispatch',reference:'OUT-002',correspondent:'City Museum',
      subject:'Field trip confirmation',date:dates.today};
    const add=(scope,campus,id,values)=>write(scope,campus,id,'add',0,values);
    const schedule=(scope,campus,id,expected,followUpDueOn,followUpNote='')=>
      write(scope,campus,id,'schedule',expected,{followUpDueOn,followUpNote});
    const complete=(scope,campus,id,expected)=>write(scope,campus,id,'complete',expected);

    await db.exec('set role service_role');
    assert.equal((await read(north)).campusId,'north');
    assert.deepEqual((await read(both)).campuses.map(campus=>campus.id),['north','south']);
    const unassigned=await read([school,1,noCampus,'unassigned']);
    assert.equal(unassigned.campusId,null);
    assert.deepEqual(unassigned.records,[]);
    await deny(read([school,1,teacher,'teacher']),'42501');
    await deny(read([school,1,owner,'north-office']),'42501');
    await deny(read(north,{campus:'south'}),'42501');
    await deny(add(north,'south',30,incoming),'42501');
    await deny(add(north,'north',30,{...incoming,date:dates.future}),'22023');
    await deny(add(north,'north',30,{...incoming,followUpDueOn:dates.earlier}),'22023');
    await deny(add(north,'north',30,{...incoming,followUpDueOn:null}),'22023');
    await deny(add(north,'north',30,{...incoming,subject:'  '}),'22023');

    await add(north,'north',31,incoming);
    await add(north,'north',31,incoming);
    await deny(add(north,'north',31,{...incoming,subject:'Different subject'}),'40001');
    await deny(add(other,'north',31,incoming),'40001');
    await add(north,'north',32,outgoing);
    await add(south,'south',33,{...incoming,subject:'Second campus invite'});
    await add(other,'north',34,{...incoming,subject:'Other school invite'});
    const list=await read(north);
    assert.deepEqual(list.records.map(row=>row.id),[uuid(32),uuid(31)]);
    assert.equal(list.pendingCount,1);
    assert.equal(list.overdueCount,1);
    assert.equal(list.today,dates.today);
    assert.equal(list.records[1].reference,'REF_01%');
    assert.deepEqual((await read(north,{query:'_01%'})).records.map(row=>row.id),[uuid(31)]);
    assert.deepEqual((await read(north,{query:'city MUSEUM'})).records.map(row=>row.id),[uuid(32)]);
    assert.deepEqual((await read(north,{query:'exhibition',direction:'inward',followUp:'overdue'})).records.map(row=>row.id),[uuid(31)]);
    assert.deepEqual((await read(north,{query:'exhibition',direction:'dispatch'})).records,[]);
    await deny(complete(north,'north',32,1),'22023');
    await deny(complete(south,'south',31,1),'42501');
    await deny(complete(other,'north',31,1),'42501');

    await complete(both,'north',31,1);
    await complete(both,'north',31,1);
    assert.equal((await read(north,{followUp:'pending'})).records.length,0);
    const completed=(await read(north,{followUp:'completed'})).records[0];
    assert.ok(completed.completedAt);
    assert.equal(completed.revision,2);
    assert.equal(completed.followUpNote,'Confirm headcount');
    await deny(schedule(north,'north',31,1,dates.future),'40001');
    await schedule(north,'north',31,2,dates.future,'Confirm new dates');
    await schedule(north,'north',31,2,dates.future,'Confirm new dates');
    await deny(complete(both,'north',31,1),'40001');
    await deny(schedule(north,'north',32,1,dates.mail),'22023');
    await schedule(north,'north',32,1,dates.future);
    const pending=await read(north,{followUp:'pending'});
    assert.equal(pending.pendingCount,2);
    assert.equal(pending.overdueCount,0);
    assert.equal(pending.records.find(row=>row.id===uuid(31)).completedAt,null);
    assert.deepEqual((await read(north,{followUp:'completed'})).records,[]);
    assert.deepEqual((await read(both,{campus:'south',followUp:'overdue'})).records.map(row=>row.id),[uuid(33)]);

    for(let id=40;id<60;id++)await add(north,'north',id,{...outgoing,reference:'OUT-'+id});
    assert.equal((await read(north)).hasMore,true);
    assert.equal((await read(north)).records.length,20);
    assert.equal((await read(north,{page:1})).records.length,2);
    await deny(db.query('select * from public.academyos_front_office_mail'),'42501');
    await db.exec('set role authenticated');
    await deny(read(north),'42501');
    await deny(complete(north,'north',32,2),'42501');
    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and user_id=$2",[school,northOffice]);
    await db.exec('set role service_role');
    await deny(read(north),'42501');
    await deny(schedule(north,'north',32,2,dates.future),'42501');
    console.log('Mail register passed campus scope, search, date validation, follow-up revisions, retries and pagination.');
  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
