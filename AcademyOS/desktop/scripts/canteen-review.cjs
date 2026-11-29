// Run from desktop with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = number => '00000000-0000-4000-8000-' + String(number).padStart(12,'0');
const school = uuid(1), otherSchool = uuid(2), today = '2026-11-30', tomorrow = '2026-12-01';
const staff = {
  north: {actor: uuid(3), role: 'Canteen'},
  south: {actor: uuid(4), role: 'Canteen'},
  both: {actor: uuid(5), role: 'Teacher'},
  teacher: {actor: uuid(6), role: 'Teacher'},
  unassigned: {actor: uuid(7), role: 'Canteen'},
  owner: {actor: uuid(8), role: 'School Admin'},
  pending: {actor: uuid(9), role: 'Canteen'},
};
const configuration = {
  members: Object.entries(staff).map(([id,{role}]) => ({
    id, role, email: id+'@test.example', status: id==='pending'?'Invited':'Active',
  })),
  campuses: [
    {id:'north',name:'North',staffIds:['north','both','teacher','owner','pending']},
    {id:'south',name:'South',staffIds:['south'],inChargeId:'both'},
  ],
  roleAssignments: [{memberId:'both',userId:staff.both.actor,roles:['Canteen']}],
};

async function run() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);
      grant select,update on public.academyos_workspaces,public.academyos_invitations to service_role;
    `);
    const approvals = readFileSync('supabase/migrations/20261126021900_shared_approvals.sql','utf8');
    const start = approvals.indexOf('create function public.academyos_approval_campuses(');
    assert.ok(start>=0);
    await db.exec(approvals.slice(start,approvals.indexOf('$$;',start)+3));
    await db.exec(readFileSync('supabase/migrations/20261202120000_canteen.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',
      [school,otherSchool,staff.owner.actor,configuration]);
    for (const [member,{actor}] of Object.entries(staff)) {
      if (member==='owner') continue;
      await db.query('insert into public.academyos_invitations values($1,$3,$4,$5,$6),($2,$3,$4,$5,$6)',
        [school,otherSchool,actor,member,member+'@test.example',member==='pending'?'pending':'accepted']);
    }
    await db.exec('set role service_role');

    function rpc(member,func,args,{workspace=school,revision=1,actor=staff[member].actor}={}) {
      const params=[workspace,revision,actor,member,...args];
      const placeholders=params.map((_,index)=>'$'+(index+1)).join(',');
      return db.query('select public.academyos_'+func+'('+placeholders+') as value',params)
        .then(result=>result.rows[0].value);
    }
    const read=(member,{campus=null,date=null,page=0,...scope}={})=>
      rpc(member,'read_canteen',[campus,today,date,page],scope);
    const dish=(member,{campus='north',id=uuid(10),expected=0,archive=false,date=today,meal='lunch',
      name='Sesame noodles',allergens=['sesame'],...scope}={})=>
      rpc(member,'save_canteen_dish',[campus,id,expected,archive,date,meal,name,allergens],scope);
    const stock=(member,{campus='north',id=uuid(20),expected=0,archive=false,name='Rice',
      unit='kg',quantity=5.25,minimum=5,...scope}={})=>
      rpc(member,'save_canteen_stock',[campus,id,expected,archive,name,unit,quantity,minimum],scope);
    const deny=(promise,code='42501')=>assert.rejects(promise,error=>error.code===code);

    assert.deepEqual((await read('north')).campuses,[{id:'north',name:'North'}]);
    assert.deepEqual((await read('both')).campuses.map(campus=>campus.id),['north','south']);
    assert.equal((await read('unassigned')).campusId,null);
    await deny(read('north',{campus:'south'}));
    await deny(read('teacher'));
    await deny(read('owner'));
    await deny(read('pending'));
    await deny(read('north',{actor:staff.south.actor}));
    await deny(dish('north',{campus:'south'}));
    await deny(stock('south'));
    await deny(stock('unassigned'));
    await deny(dish('north',{allergens:['sesame','sesame']}),'22023');
    await deny(dish('north',{allergens:['unrecognized']}),'22023');
    await deny(dish('north',{allergens:[null]}),'22023');

    await dish('north');
    await dish('north');
    await dish('north',{id:uuid(11),name:'Dal',allergens:null});
    await dish('north',{id:uuid(12),name:'Plain rice',allergens:[]});
    await dish('north',{id:uuid(13),name:'Fruit bowl',meal:'snack',date:tomorrow});
    await deny(dish('north',{id:uuid(14),name:'sesame noodles'}),'23505');
    const menu=await read('north');
    assert.deepEqual(menu.counts,{todayDishes:3,unreviewedToday:1,stockItems:0,lowStock:0});
    assert.deepEqual(menu.dishes.map(item=>[item.name,item.allergens,item.revision]),
      [['Dal',null,1],['Plain rice',[],1],['Sesame noodles',['sesame'],1]]);
    assert.deepEqual((await read('north',{date:tomorrow})).dishes.map(item=>item.name),['Fruit bowl']);
    assert.deepEqual((await read('south')).dishes,[]);
    assert.deepEqual((await read('north',{workspace:otherSchool})).dishes,[]);
    await deny(dish('south',{campus:'south',expected:1}),'40001');

    await dish('both',{id:uuid(11),expected:1,name:'Dal',allergens:['milk']});
    await deny(dish('north',{id:uuid(11),expected:1,name:'Red dal'}),'40001');
    assert.equal((await read('north')).counts.unreviewedToday,0);
    await dish('north',{id:uuid(11),expected:2,archive:true});
    await dish('north',{id:uuid(11),expected:2,archive:true});
    assert.equal((await read('north')).counts.todayDishes,2);

    await deny(stock('north',{quantity:-1}),'22023');
    await deny(stock('north',{quantity:5.0001}),'22023');
    await stock('north');
    await stock('north');
    await deny(stock('north',{id:uuid(21),name:'rice'}),'23505');
    assert.equal((await read('north')).counts.lowStock,0);
    await stock('both',{expected:1,quantity:5});
    await deny(stock('north',{expected:1,quantity:4}),'40001');
    assert.equal((await read('north')).counts.lowStock,1);
    await stock('north',{expected:2,archive:true});
    assert.equal((await read('north')).counts.lowStock,0);
    await stock('north',{id:uuid(21),quantity:0,minimum:0});
    assert.equal((await read('north')).counts.lowStock,1);
    for (let index=0; index<24; index++) {
      await stock('north',{id:uuid(40+index),name:'Stock '+String(index).padStart(2,'0')});
    }
    const firstPage=await read('north'),secondPage=await read('north',{page:1});
    assert.equal(firstPage.stock.length,24);
    assert.equal(firstPage.hasMoreStock,true);
    assert.equal(secondPage.stock.length,1);
    assert.equal(secondPage.hasMoreStock,false);
    assert.equal(secondPage.counts.stockItems,25);
    assert.deepEqual((await read('south')).stock,[]);

    await db.exec('reset role; set role authenticated');
    await deny(db.query('select * from public.academyos_canteen_dishes'));
    await deny(db.query('select * from public.academyos_canteen_stock'));
    await deny(read('north'));
    await db.exec('reset role; set role anon');
    await deny(read('north'));
    await db.exec('reset role');

    configuration.campuses[0].staffIds = ['both','teacher','owner'];
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[school,configuration]);
    await db.exec('set role service_role');
    await deny(read('north'),'40001');
    await deny(stock('north',{revision:2}));
    assert.equal((await read('north',{revision:2})).campusId,null);
    console.log('Canteen database checks passed.');
  } finally {
    await db.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1});
