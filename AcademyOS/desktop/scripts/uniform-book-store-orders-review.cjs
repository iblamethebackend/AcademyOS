// Run from desktop with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid=number=>'00000000-0000-4000-8000-'+number.toString(16).padStart(12,'0');
const school=uuid(1),otherSchool=uuid(2),storeRole='Uniform & Book Store';
const actors={north:uuid(3),south:uuid(4),both:uuid(5),teacher:uuid(6),unassigned:uuid(7)};
const configuration={
  members:Object.keys(actors).map(id=>({
    id,email:id+'@test.example',status:'Active',role:id==='both'||id==='teacher'?'Teacher':storeRole,
  })),
  campuses:[
    {id:'north',name:'North',staffIds:['north','both','teacher']},
    {id:'south',name:'South',staffIds:['south'],inChargeId:'both'},
  ],
  roleAssignments:[{memberId:'both',userId:actors.both,roles:[storeRole]}],
};
const uniform=uuid(170),book=uuid(171),southBook=uuid(172),otherBook=uuid(173);
const order=uuid(300),southOrder=uuid(301);
const size=(label,quantity,minimum)=>({label,quantity,minimum});
const line=(itemId,size,quantity)=>({itemId,size,quantity});
const sizes=[size('S',0,0),size('M',8,2)];
const requested=[line(uniform.toUpperCase(),' s ',3),line(uniform,'m',1),line(book,null,2)];
const expected=[
  {itemId:uniform,category:'uniform',name:'House jersey',size:'S',quantity:3},
  {itemId:uniform,category:'uniform',name:'House jersey',size:'M',quantity:1},
  {itemId:book,category:'book',name:'Math 100%',size:null,quantity:2},
];
const deny=(promise,code='42501')=>assert.rejects(promise,error=>error.code===code);

async function run() {
  const db=new PGlite();
  try {
    await db.exec([
      'create role anon; create role authenticated; create role service_role bypassrls;',
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);',
      'create table public.academyos_invitations(workspace_id uuid,user_id uuid,member_id text,email text,status text);',
    ].join('\n'));

    const approvals=readFileSync('supabase/migrations/20261126021900_shared_approvals.sql','utf8');
    const start=approvals.indexOf('create function public.academyos_approval_campuses(');
    assert.ok(start>=0);
    await db.exec(approvals.slice(start,approvals.indexOf('$$;',start)+3));
    await db.exec(readFileSync('supabase/migrations/20261202150000_uniform_book_store.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202160000_uniform_book_store_orders.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',
      [school,otherSchool,uuid(8),configuration]);
    for (const [member,actor] of Object.entries(actors)) {
      await db.query("insert into public.academyos_invitations values($1,$3,$4,$5,'accepted'),($2,$3,$4,$5,'accepted')",
        [school,otherSchool,actor,member,member+'@test.example']);
    }
    await db.exec('set role service_role');

    function rpc(fn,member,args,{workspace=school,campus='north',revision=1,actor=actors[member]}={}) {
      const params=[workspace,revision,actor,member,campus,...args];
      const placeholders=params.map((_,index)=>'$'+(index+1)).join(',');
      return db.query('select public.academyos_'+fn+'('+placeholders+') as value',params)
        .then(result=>result.rows[0].value);
    }
    const find=(member,query,scope)=>rpc('find_uniform_book_store_order_items',member,[query],scope);
    const read=(member,view='pending',page=0,scope)=>rpc('read_uniform_book_store_orders',member,[view,page],scope);
    const create=(member,id=order,lines=requested,scope,reference='Counter slip 10')=>
      rpc('create_uniform_book_store_order',member,[id,reference,lines],scope);
    const fulfill=(member,id=order,expected=1,scope)=>rpc('fulfill_uniform_book_store_order',member,[id,expected],scope);
    const catalogue=(member,id,category,name,itemSizes,scope,expected=0,archive=false)=>
      rpc('save_uniform_book_store_item',member,[id,expected,category,name,itemSizes,archive],scope);

    await catalogue('north',uniform,'uniform','House jersey',sizes);
    await catalogue('north',book,'book','Math 100%',[]);
    await catalogue('south',southBook,'book','South guide',[],{campus:'south'});
    await catalogue('north',otherBook,'book','Other school guide',[],{workspace:otherSchool});

    const emptyQueue={orders:[],pendingCount:0,hasMore:false};
    assert.deepEqual(await read('north'),emptyQueue);
    assert.deepEqual(await find('north',''),[
      {id:uniform,category:'uniform',name:'House jersey',sizes},
      {id:book,category:'book',name:'Math 100%',sizes:[]},
    ]);
    assert.deepEqual((await find('north','  MaTh ')).map(item=>item.id),[book]);
    assert.deepEqual((await find('north','%')).map(item=>item.id),[book]);
    assert.deepEqual((await find('both','',{campus:'south'})).map(item=>item.id),[southBook]);
    await deny(read('north','pending',0,{campus:'south'}));
    await deny(find('north','',{campus:'south'}));
    await deny(create('north',order,[line(southBook,null,1)],{campus:'south'}));
    await deny(fulfill('north',order,1,{campus:'south'}));
    await deny(read('north','pending',0,{actor:actors.south}));
    await deny(find('teacher',''));
    await deny(read('unassigned'));
    await deny(read('north','invalid'),'22023');
    await deny(read('north','pending',-1),'22023');

    for (const invalid of [null,[],[null],[{}],[{itemId:book,quantity:1}],
      [line('not-a-uuid',null,1)],[line(book,null,0)],[line(book,null,1000)],[line(book,null,1.5)],
      [line(book,null,'2')],[line(book,false,1)],[line(book,'S',1)],[line(uniform,null,1)],
      [line(uniform,'XXL',1)],[line(southBook,null,1)],[line(otherBook,null,1)],
      [line(uniform,'s',1),line(uniform.toUpperCase(),'S',1)],
      [{...line(book,null,1),price:20}],Array.from({length:21},()=>line(book,null,1))]) {
      await deny(create('north',order,invalid),'22023');
    }

    await create('north');
    await create('north',order,[line(uniform,'S',3),line(uniform,'M',1),line(book,null,2)]);
    await deny(create('north',order,requested,{},'Another reference'),'40001');
    await deny(create('both'),'40001');
    await create('south',southOrder,[line(southBook,null,1)],{campus:'south'});
    const pending=await read('north');
    assert.equal(pending.pendingCount,1);
    assert.equal(pending.orders.length,1);
    assert.deepEqual(pending.orders[0].items,expected);
    assert.equal(pending.orders[0].status,'pending');
    assert.equal(pending.orders[0].revision,1);
    assert.equal(typeof pending.orders[0].createdAt,'string');
    assert.equal(typeof pending.orders[0].updatedAt,'string');
    assert.deepEqual((await find('north','jersey'))[0].sizes,sizes);
    assert.deepEqual((await read('both','pending',0,{campus:'south'})).orders.map(row=>row.id),[southOrder]);
    assert.deepEqual(await read('north','pending',0,{workspace:otherSchool}),emptyQueue);

    await catalogue('north',uniform,'uniform','Updated house jersey',[size('M',8,2)],{},1);
    await catalogue('north',book,null,null,null,{},1,true);
    assert.deepEqual(await find('north','Math'),[]);
    await deny(create('north',uuid(302),requested),'22023');
    await create('north');
    await deny(fulfill('south',order,1,{campus:'south'}),'40001');
    await deny(fulfill('north',order,1,{workspace:otherSchool}),'40001');
    await deny(fulfill('north',order,2),'40001');
    await fulfill('north');
    await fulfill('north');
    await deny(fulfill('both'),'40001');
    assert.deepEqual(await read('north'),emptyQueue);
    const fulfilled=await read('north','fulfilled');
    assert.equal(fulfilled.pendingCount,0);
    assert.equal(fulfilled.orders.length,1);
    assert.deepEqual(fulfilled.orders[0].items,expected);
    assert.equal(fulfilled.orders[0].status,'fulfilled');
    assert.equal(fulfilled.orders[0].revision,2);
    assert.equal((await find('north','jersey'))[0].sizes[0].quantity,8);

    for (let index=0;index<25;index++) {
      await create('north',uuid(400+index),[line(uniform,'M',1)]);
    }
    const firstPage=await read('north');
    assert.equal(firstPage.pendingCount,25);
    assert.equal(firstPage.orders.length,24);
    assert.equal(firstPage.hasMore,true);
    const secondPage=await read('north','pending',1);
    assert.equal(secondPage.pendingCount,25);
    assert.deepEqual(secondPage.orders.map(row=>row.id),[uuid(424)]);
    assert.equal(secondPage.hasMore,false);
    assert.equal((await read('north','fulfilled')).pendingCount,25);

    await deny(db.query('select * from public.academyos_uniform_book_store_orders'));
    await deny(rpc('require_uniform_book_store_order_campus','north',[]));
    await db.exec('reset role; set role authenticated');
    await deny(read('north'));
    await deny(create('north'));
    await deny(fulfill('north'));
    await db.exec('reset role; set role anon');
    await deny(find('north',''));
    await db.exec('reset role');

    const reassigned={...configuration,campuses:[
      {...configuration.campuses[0],staffIds:['both','teacher']},configuration.campuses[1],
    ]};
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[school,reassigned]);
    await db.exec('set role service_role');
    await deny(read('north'),'40001');
    await deny(find('north',''),'40001');
    await deny(fulfill('north',uuid(400),1,{revision:2}));
    assert.equal((await read('both','pending',0,{revision:2})).pendingCount,25);
    console.log('Uniform & Book Store order database checks passed.');
  } finally {
    await db.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1});
