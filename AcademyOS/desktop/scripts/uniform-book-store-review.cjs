// Run from desktop with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid=number=>'00000000-0000-4000-8000-'+String(number).padStart(12,'0');
const school=uuid(1),otherSchool=uuid(2),storeRole='Uniform & Book Store';
const staff={
  north:{actor:uuid(3),role:storeRole},
  south:{actor:uuid(4),role:storeRole},
  both:{actor:uuid(5),role:'Teacher'},
  teacher:{actor:uuid(6),role:'Teacher'},
  unassigned:{actor:uuid(7),role:storeRole},
  owner:{actor:uuid(8),role:'School Admin'},
  pending:{actor:uuid(9),role:storeRole},
  inactive:{actor:uuid(10),role:storeRole},
};
const configuration={
  members:Object.entries(staff).map(([id,{role}])=>({
    id,role,email:id+'@test.example',status:id==='pending'?'Invited':id==='inactive'?'Inactive':'Active',
  })),
  campuses:[
    {id:'south',name:'South',staffIds:['south'],inChargeId:'both'},
    {id:'north',name:'North',staffIds:['north','both','teacher','owner','pending','inactive']},
  ],
  roleAssignments:[{memberId:'both',userId:staff.both.actor,roles:[storeRole]}],
};
const size=(label,quantity,minimum)=>({label,quantity,minimum});
const uniforms=[size('S',2,2),size('M',8,2),size('L',0,0)];
const books=[];
const deny=(promise,code='42501')=>assert.rejects(promise,error=>error.code===code);

async function run() {
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);
    `);

    const approvals=readFileSync('supabase/migrations/20261126021900_shared_approvals.sql','utf8');
    const start=approvals.indexOf('create function public.academyos_approval_campuses(');
    assert.ok(start>=0);
    await db.exec(approvals.slice(start,approvals.indexOf('$$;',start)+3));
    await db.exec(readFileSync('supabase/migrations/20261202150000_uniform_book_store.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',
      [school,otherSchool,staff.owner.actor,configuration]);
    for (const [member,{actor}] of Object.entries(staff)) {
      if(member==='owner') continue;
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
    const read=(member,{campus=null,category='all',page=0,...scope}={})=>
      rpc(member,'read_uniform_book_store',[campus,category,page],scope);
    const save=(member,{campus='north',id=uuid(100),expected=0,category='uniform',
      name='House jersey',sizes=uniforms,archive=false,...scope}={})=>
      rpc(member,'save_uniform_book_store_item',[campus,id,expected,category,name,sizes,archive],scope);

    assert.deepEqual(await read('north'),{
      campuses:[{id:'north',name:'North'}],campusId:'north',items:[],hasMore:false,
      counts:{items:0,uniforms:0,books:0,lowStock:0},
    });
    assert.deepEqual((await read('both')).campuses.map(campus=>campus.id),['north','south']);
    assert.equal((await read('south')).campusId,'south');
    assert.equal((await read('unassigned')).campusId,null);
    assert.deepEqual((await read('unassigned')).items,[]);
    await deny(read('north',{campus:'south'}));
    await deny(read('north',{actor:staff.south.actor}));
    for (const member of ['teacher','owner','pending','inactive']) {
      await deny(read(member));
      await deny(save(member));
    }
    await deny(save('unassigned'));
    await deny(save('south'));
    await deny(save('north',{campus:null}));
    await deny(read('north',{category:'stock'}),'22023');
    await deny(read('north',{page:-1}),'22023');

    await deny(save('north',{name:' '}),'22023');
    await deny(save('north',{category:'supplies'}),'22023');
    for (const invalid of [null,[],[null],[{}],[size('',1,0)],[size(' S',1,0)],[size('S',1,-1)],
      [size('S',-1,0)],[size('S',1.5,0)],[size('S',1,0.5)],[size('S',1,1000000)],
      [size('S','1',0)],[size('S',1000000,0)],[size('S',0,0),size('s',1,0)],
      [{...size('S',1,0),price:50}],Array.from({length:25},(_,index)=>size('Size '+index,1,0))]) {
      await deny(save('north',{sizes:invalid}),'22023');
    }
    await deny(save('north',{category:'book'}),'22023');
    await deny(save('north',{category:'book',sizes:[size('',1,0)]}),'22023');

    await save('north');
    await save('north');
    await deny(save('north',{id:uuid(101),name:'house JERSEY'}),'23505');
    await save('north',{id:uuid(101),category:'book',name:'House jersey',sizes:books});
    await save('south',{id:uuid(102),campus:'south'});
    await deny(save('south',{campus:'south',expected:1}),'40001');
    await deny(save('north',{workspace:otherSchool,expected:1}),'40001');
    assert.deepEqual((await read('north',{workspace:otherSchool})).items,[]);
    assert.deepEqual((await read('north')).counts,{items:2,uniforms:1,books:1,lowStock:2});
    const uniformOnly=await read('north',{category:'uniform'});
    assert.equal(uniformOnly.items.length,1);
    assert.deepEqual(uniformOnly.items[0],{id:uuid(100),category:'uniform',name:'House jersey',sizes:uniforms,revision:1});
    assert.deepEqual(uniformOnly.counts,{items:2,uniforms:1,books:1,lowStock:2});
    assert.deepEqual((await read('north',{category:'book'})).items.map(item=>item.sizes),[books]);
    assert.deepEqual((await read('both',{campus:'south'})).items.map(item=>item.id),[uuid(102)]);

    await deny(save('north',{expected:1,category:'book',sizes:books}),'22023');
    const revised=[size('S',10,2),size('M',8,2),size('L',3,0)];
    await save('both',{expected:1,sizes:revised});
    await save('both',{expected:1,sizes:revised});
    await deny(save('north',{expected:1,sizes:revised}),'40001');
    assert.deepEqual((await read('north',{category:'uniform'})).items[0].sizes,revised);
    assert.equal((await read('north',{category:'uniform'})).items[0].revision,2);
    assert.equal((await read('north')).counts.lowStock,0);

    await save('north',{expected:2,archive:true,category:null,name:null,sizes:null});
    await save('north',{expected:2,archive:true,category:null,name:null,sizes:null});
    await deny(save('north',{expected:3}),'40001');
    assert.deepEqual((await read('north',{category:'uniform'})).items,[]);
    assert.deepEqual((await read('north')).counts,{items:1,uniforms:0,books:1,lowStock:0});
    await save('north',{id:uuid(103)});
    for (let index=0;index<24;index++) {
      await save('north',{id:uuid(200+index),name:'School trousers '+index,sizes:[size('42',999999,0)]});
    }
    const firstPage=await read('north'),secondPage=await read('north',{page:1});
    assert.equal(firstPage.items.length,24);
    assert.equal(firstPage.hasMore,true);
    assert.equal(secondPage.items.length,2);
    assert.equal(secondPage.hasMore,false);
    assert.equal(secondPage.counts.items,26);

    await deny(db.query('select * from public.academyos_uniform_book_store_items'));
    await deny(rpc('north','uniform_book_store_campuses',[]));
    await db.exec('reset role; set role authenticated');
    await deny(read('north'));
    await deny(save('north'));
    await db.exec('reset role; set role anon');
    await deny(read('north'));
    await db.exec('reset role');

    const revisedConfig={
      ...configuration,
      roleAssignments:[...configuration.roleAssignments,{memberId:'owner',userId:staff.owner.actor,roles:[storeRole]}],
      campuses:configuration.campuses.map(campus=>({
        ...campus,staffIds:campus.staffIds.filter(id=>id!=='north'),
      })),
    };
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[school,revisedConfig]);
    await db.exec('set role service_role');
    await deny(read('north'),'40001');
    await deny(save('north'),'40001');
    await deny(save('north',{revision:2}));
    assert.equal((await read('north',{revision:2})).campusId,null);
    assert.equal((await read('owner',{revision:2})).campusId,'north');
    await deny(read('owner',{revision:2,campus:'south'}));
    console.log('Uniform & Book Store database checks passed.');
  } finally {
    await db.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1});
