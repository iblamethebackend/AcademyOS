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
const configuration={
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
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,school_name text,revision integer,configuration jsonb);'+
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);');
    for(const [file,name] of [
      ['20261126021900_shared_approvals','academyos_approval_campuses'],
      ['20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'],
      ['20261203190000_authorised_pickup','academyos_pickup_office_scope'],
    ]) await db.exec(definition(file,name));
    await db.exec(migration('20261203200000_front_office_visitors'));
    await db.query("insert into public.academyos_workspaces values ($1,$3,'Riverdale School',1,$4),($2,$3,'Other School',1,$4)",
      [school,foreign,owner,configuration]);
    for(const [member,actor] of members)
      await db.query("insert into public.academyos_invitations values ($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,foreign,member,actor,member+'@example.test']);

    const rpc=async(name,args)=>{
      const params=args.map((_,i)=>'$'+(i+1)).join(',');
      return (await db.query('select public.academyos_'+name+'('+params+') as result',args)).rows[0].result;
    };
    const north=[school,1,northOffice,'north-office'];
    const south=[school,1,southOffice,'south-office'];
    const both=[school,1,bothOffice,'both-office'];
    const other=[foreign,1,northOffice,'north-office'];
    const read=(scope,site=null,history=false,page=0)=>rpc('read_visitor_log',[...scope,site,history,page]);
    const change=(scope,site,id,action,name=null,host=null,reason=null)=>
      rpc('change_visitor_log',[...scope,site,uuid(id),action,name,host,reason]);
    const arrive=(scope,site,id,name='Asha Shah',host='Science Department',reason='Visit to the science fair')=>
      change(scope,site,id,'check_in',name,host,reason);
    const depart=(scope,site,id)=>change(scope,site,id,'check_out');
    const pass=(scope,id)=>rpc('read_visitor_pass',[...scope,uuid(id)]);

    await db.exec('set role service_role');
    assert.deepEqual(await read(north),{campusId:'north',campuses:[{id:'north',name:'North campus'}],activeCount:0,hasMore:false,visits:[]});
    assert.deepEqual((await read(both)).campuses.map(site=>site.id),['north','south']);
    assert.equal((await read([school,1,noCampus,'unassigned'])).campusId,null);
    await deny(read([school,1,teacher,'teacher']),'42501');
    await deny(read([school,1,owner,'north-office']),'42501');
    await deny(read(north,'south'),'42501');
    await deny(arrive(north,'south',30),'42501');
    await deny(arrive(north,'north',30,'Asha Shah','Science Department',' '),'22023');

    const first=await arrive(north,'north',31,' Asha Shah ');
    assert.deepEqual(first,{id:uuid(31),passNumber:1,checkedOutAt:null});
    assert.deepEqual(await arrive(north,'north',31),first);
    await deny(arrive(north,'north',31,'Different visitor'),'40001');
    await deny(arrive(other,'north',31),'40001');
    assert.equal((await arrive(south,'south',32,'Second Visitor')).passNumber,2);
    assert.equal((await arrive(other,'north',33,'Other School Visitor')).passNumber,1);
    assert.equal((await arrive(north,'north',34)).passNumber,3);
    assert.equal((await read(north)).activeCount,2);
    assert.equal((await read(south)).activeCount,1);
    assert.deepEqual((await read(both,'south')).visits.map(visit=>visit.id),[uuid(32)]);
    const printed=await pass(north,31);
    assert.equal(printed.school,'Riverdale School');
    assert.equal(printed.campus,'North campus');
    assert.equal(printed.visitor,'Asha Shah');
    assert.equal(printed.host,'Science Department');
    assert.equal(printed.number,1);
    assert.ok(printed.checkedInAt);
    assert.equal(Object.hasOwn(printed,'reason'),false);
    await deny(pass(south,31),'42501');
    await deny(pass(other,31),'42501');
    await deny(depart(south,'south',31),'42501');
    await deny(depart(other,'north',31),'42501');

    const finished=await depart(both,'north',31);
    assert.ok(finished.checkedOutAt);
    assert.deepEqual(await depart(north,'north',31),finished);
    await deny(pass(north,31),'42501');
    assert.deepEqual((await read(north)).visits.map(visit=>visit.id),[uuid(34)]);
    const history=await read(north,'north',true);
    assert.equal(history.activeCount,1);
    assert.deepEqual(history.visits.map(visit=>visit.id),[uuid(31)]);
    assert.equal(history.visits[0].reason,'Visit to the science fair');
    assert.equal(history.visits[0].checkedOutAt,finished.checkedOutAt);
    assert.ok(Date.parse(history.visits[0].checkedOutAt)>=Date.parse(history.visits[0].checkedInAt));
    assert.deepEqual((await read(south,null,true)).visits,[]);
    assert.deepEqual(await arrive(north,'north',31),finished);

    for(let id=40;id<60;id++)await arrive(north,'north',id,'Visitor '+id);
    const page=await read(north,'north',false,0);
    assert.equal(page.visits.length,20);
    assert.equal(page.activeCount,21);
    assert.equal(page.hasMore,true);
    assert.deepEqual((await read(north,'north',false,1)).visits.map(visit=>visit.id),[uuid(34)]);
    await deny(db.query('select * from public.academyos_visitor_log'),'42501');
    await deny(db.query('select * from public.academyos_visitor_pass_counters'),'42501');
    await db.exec('set role authenticated');
    await deny(read(north),'42501');
    await deny(pass(north,34),'42501');
    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and user_id=$2",[school,northOffice]);
    await db.exec('set role service_role');
    await deny(read(north),'42501');
    await deny(depart(north,'north',34),'42501');
    assert.equal((await pass(both,34)).number,3);
    console.log('Visitor log passed campus authorization, numbering, retries, printable passes, history and paging.');
  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
