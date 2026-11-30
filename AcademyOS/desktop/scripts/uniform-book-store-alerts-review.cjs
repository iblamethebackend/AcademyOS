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
    for(const migration of ['20261202170000_uniform_book_store_fulfillment_stock.sql','20261202180000_uniform_book_store_returns.sql']){
      await db.exec(readFileSync('supabase/migrations/'+migration,'utf8'));
    }
    // Existing low uniform stock is included by the migration backfill.
    await db.query("update public.academyos_uniform_book_store_items set sizes=$2 where id=$1",
      [uniform,[size('S',0,2),size('M',8,2)]]);
    await db.exec(readFileSync('supabase/migrations/20261202190000_uniform_book_store_low_stock.sql','utf8'));
    await db.exec('set role service_role');
    const alerts=(member='north',scope,page=0)=>rpc('read_store_stock_alerts',member,[page],scope);
    const seen=(id,member='north',scope)=>rpc('see_store_stock_alert',member,[id],scope);
    const stock=()=>rpc('read_uniform_book_store','north',['all',0]);
    const getItem=async id=>(await stock()).items.find(item=>item.id===id);
    const setBook=async(quantity,minimum)=>{
      const item=await getItem(book);
      return rpc('save_uniform_book_store_item','north',[book,item.revision,'book',item.name,[],false,quantity,minimum]);
    };
    let result=await alerts();
    assert.equal(result.alerts.length,1);
    assert.equal(result.alerts[0].size,'S');
    assert.equal(result.unreadCount,1);
    const first=result.alerts[0].id;
    await seen(first);
    await seen(first);
    assert.equal((await alerts()).unreadCount,0);
    assert.equal((await alerts('both')).unreadCount,1);
    await deny(alerts('south',{campus:'north'}));
    await deny(seen(first,'south',{campus:'south'}),'40001');
    await deny(alerts('teacher'));
    await deny(alerts('north',{actor:actors.south}));
    await deny(alerts('north',undefined,-1),'22023');
    assert.equal((await alerts('north',{workspace:otherSchool})).alerts.length,0);
    await setBook(5,5); // Exactly at the level is not below it.
    assert.equal((await alerts()).alerts.length,1);
    await create('north',uuid(900),[line(book,null,2),line(uniform,'M',7)]);
    await fulfill('north',uuid(900));
    result=await alerts();
    assert.equal(result.alerts.length,3);
    assert.equal(result.unreadCount,2);
    const bookAlert=result.alerts.find(alert=>alert.name==='Math 100%');
    assert.equal(bookAlert.quantity,3);
    assert.equal(bookAlert.minimum,5);
    assert.equal((await stock()).counts.lowStock,3);
    await fulfill('north',uuid(900));
    assert.equal((await alerts()).alerts.length,3);
    await seen(bookAlert.id);
    await setBook(2,5);
    const stillLow=(await alerts()).alerts.find(alert=>alert.name==='Math 100%');
    assert.equal(stillLow.id,bookAlert.id);
    assert.equal(stillLow.quantity,2);
    assert.equal(stillLow.seen,true);

    // Returns and stock corrections resolve alerts in the same transaction.
    await rpc('return_uniform_book_store_order','north',[uuid(900),2,uuid(901),[line(uniform,'M',7)]]);
    assert.equal((await alerts()).alerts.some(alert=>alert.size==='M'),false);
    await setBook(5,5);
    await deny(seen(bookAlert.id),'40001');
    await setBook(4,5);
    const renewed=(await alerts()).alerts.find(alert=>alert.name==='Math 100%');
    assert.notEqual(renewed.id,bookAlert.id);
    assert.equal(renewed.seen,false);
    await setBook(0,0); // A zero reorder level disables alerts.
    assert.equal((await alerts()).alerts.some(alert=>alert.name==='Math 100%'),false);
    await setBook(0,2);
    await create('north',uuid(902),[line(uniform,'M',1),line(book,null,1)]);
    const before=JSON.stringify(await alerts());
    await deny(fulfill('north',uuid(902)),'40001');
    assert.equal(JSON.stringify(await alerts()),before);

    // Removing a size or archiving a catalogue item resolves its alert.
    const current=await getItem(uniform);
    await catalogue('north',uniform,'uniform','House jersey',[size('M',8,2)],{},current.revision);
    await deny(seen(first),'40001');
    const archived=await getItem(book);
    await catalogue('north',book,null,null,null,{},archived.revision,true);
    assert.equal((await alerts()).alerts.length,0);
    await deny(db.query('select * from public.academyos_store_stock_alerts'));
    await deny(db.query('select * from public.academyos_store_stock_alert_reads'));
    await deny(db.query('select public.academyos_sync_store_stock_alerts($1)',[uniform]));
    // Pagination and a new staff member both use current campus access.
    for(let index=0;index<26;index++){
      await rpc('save_uniform_book_store_item','north',[uuid(1000+index),0,'book','Guide '+index,[],false,0,1]);
    }
    result=await alerts();
    assert.equal(result.alerts.length,24);
    assert.equal(result.hasMore,true);
    assert.equal(result.unreadCount,26);
    assert.equal((await alerts('north',undefined,1)).alerts.length,2);
    await db.exec('reset role; set role authenticated');
    await deny(alerts());
    await deny(seen(result.alerts[0].id));
    await db.exec('reset role; set role anon');
    await deny(alerts());
    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where user_id=$1",[actors.north]);
    await db.exec('set role service_role');
    await deny(alerts());
    await deny(seen(result.alerts[0].id));
    console.log('Low-stock alert checks passed: boundaries, backfill, fulfillment, returns, rollback, rearming, receipts, pagination and campus access.');
  } finally { await db.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
