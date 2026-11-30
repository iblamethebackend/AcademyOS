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



    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261202170000_uniform_book_store_fulfillment_stock.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202180000_uniform_book_store_returns.sql','utf8'));
    await db.exec('set role service_role');
    const stock=()=>rpc('read_uniform_book_store','north',['all',0]).then(value=>value.items);
    const getItem=async id=>(await stock()).find(item=>item.id===id);
    const returns=(id,items,expected=2,member='north',scope,orderId=order)=>
      rpc('return_uniform_book_store_order',member,[orderId,expected,id,items],scope);
    await rpc('save_uniform_book_store_item','north',[book,1,'book','Math 100%',[],false,10]);
    await create('north',order,[line(uniform,'M',3),line(book,null,4)]);
    await deny(returns(uuid(800),[line(book,null,1)],1),'40001');
    await fulfill('north');
    assert.equal((await getItem(book)).quantity,6);
    assert.equal((await getItem(uniform)).sizes[1].quantity,5);
    await deny(returns(uuid(800),[line(book,null,1)],2,'south',{campus:'south'}),'40001');
    await deny(returns(uuid(800),[line(book,null,1)],2,'north',{campus:'south'}));
    await deny(returns(uuid(800),[line(book,null,1)],2,'teacher'));
    await deny(returns(uuid(800),[line(book,null,1)],2,'north',{workspace:otherSchool}),'40001');
    for (const invalid of [null,[],[line(book,null,0)],[line(book,null,1.5)],
      [line(book,null,1),line(book,null,1)]]) await deny(returns(uuid(800),invalid),'22023');
    await deny(returns(uuid(800),[line(uniform,'S',1)]),'40001');
    await deny(returns(uuid(800),[line(southBook,null,1)]),'40001');
    await deny(returns(uuid(800),[line(book,null,5)]),'40001');
    // A later invalid line rolls back all stock updates.
    await deny(returns(uuid(800),[line(book,null,1),line(uniform,'S',1)]),'40001');
    assert.equal((await getItem(book)).quantity,6);
    await returns(uuid(800),[line(book,null,1),line(uniform,'m',1)]);
    assert.equal((await getItem(book)).quantity,7);
    assert.equal((await getItem(uniform)).sizes[1].quantity,6);
    await returns(uuid(800),[line(book,null,1),line(uniform,'M',1)]);
    assert.equal((await getItem(book)).quantity,7);
    await deny(returns(uuid(800),[line(book,null,2)],3),'40001');
    await deny(returns(uuid(801),[line(book,null,1)],2),'40001');
    const snapshot=(await read('north','fulfilled')).orders[0];
    assert.equal(snapshot.revision,3);
    assert.equal(snapshot.returnedItems.find(item=>item.itemId===book).quantity,1);
    const fulfilledTime=snapshot.updatedAt;
    // Only one stale concurrent form may commit; both use the same expected order revision.
    const attempts=await Promise.allSettled([
      returns(uuid(801),[line(book,null,2)],3),
      returns(uuid(802),[line(book,null,2)],3,'both'),
    ]);
    assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
    assert.equal((await getItem(book)).quantity,9);
    await deny(returns(uuid(803),[line(book,null,2)],4),'40001');
    await returns(uuid(804),[line(book,null,1)],4);
    assert.equal((await getItem(book)).quantity,10);
    await deny(returns(uuid(805),[line(book,null,1)],5),'40001');
    assert.equal((await read('north','fulfilled')).orders[0].updatedAt,fulfilledTime);

    // Restore the original size if a catalogue editor removed it.
    const current=await getItem(uniform);
    await catalogue('north',uniform,'uniform','House jersey',[size('L',4,1)],{},current.revision);
    await returns(uuid(806),[line(uniform,'M',2)],5);
    assert.deepEqual((await getItem(uniform)).sizes,[size('L',4,1),size('M',2,0)]);
    await deny(returns(uuid(807),[line(uniform,'M',1)],6),'40001');
    await fulfill('north',order,6); // Returning never makes an order eligible for another stock deduction.
    assert.equal((await getItem(book)).quantity,10);

    // Archived catalogue records still receive stock without becoming active again.
    await create('north',uuid(901),[line(book,null,1)]);
    await fulfill('north',uuid(901));
    const archive=await getItem(book);
    await catalogue('north',book,null,null,null,{},archive.revision,true);
    await returns(uuid(808),[line(book,null,1)],2,'north',undefined,uuid(901));
    assert.equal(await getItem(book),undefined);
    await db.exec('reset role');
    const archived=await db.query('select quantity,archived_at from public.academyos_uniform_book_store_items where id=$1',[book]);
    assert.equal(archived.rows[0].quantity,10);
    assert.ok(archived.rows[0].archived_at);
    await db.exec('set role service_role');
    await deny(db.query('select * from public.academyos_uniform_book_store_returns'));
    await db.exec('reset role; set role authenticated');
    await deny(returns(uuid(809),[line(book,null,1)]));
    await db.exec('reset role; set role anon');
    await deny(returns(uuid(809),[line(book,null,1)]));
    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where user_id=$1",[actors.north]);
    await db.exec('set role service_role');
    await deny(returns(uuid(800),[line(book,null,1),line(uniform,'M',1)]));
    console.log('Returns database checks passed: partial returns, idempotency, limits, rollback, size restoration, archival and campus access.');
  } finally { await db.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
