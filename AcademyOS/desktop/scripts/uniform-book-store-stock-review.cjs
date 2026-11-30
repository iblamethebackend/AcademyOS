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


    // An already fulfilled order must never be deducted during migration or retry.
    await create('north',uuid(900),[line(uniform,'M',1)]);
    await fulfill('north',uuid(900));
    await create('north',uuid(901),[line(uniform,'M',2),line(book,null,1)]);
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261202170000_uniform_book_store_fulfillment_stock.sql','utf8'));
    await db.exec('set role service_role');
    const stock=()=>rpc('read_uniform_book_store','north',['all',0]).then(value=>value.items);
    const getItem=async id=>(await stock()).find(item=>item.id===id);
    const setBook=(quantity,revision)=>rpc('save_uniform_book_store_item','north',
      [book,revision,'book','Math 100%',[],false,quantity]);
    assert.equal((await getItem(book)).quantity,0);
    await fulfill('north',uuid(900));
    await fulfill('both',uuid(900));
    assert.equal((await getItem(uniform)).sizes[1].quantity,8);

    // Failure on the later book line rolls back the earlier uniform deduction.
    await assert.rejects(fulfill('north',uuid(901)),error=>error.code==='40001' && error.message.includes('Insufficient stock'));
    assert.equal((await getItem(uniform)).sizes[1].quantity,8);
    assert.equal((await read('north')).orders.find(row=>row.id===uuid(901)).status,'pending');
    await setBook(5,1);
    await setBook(5,1); // Lost-response retry.
    await deny(setBook(6,1),'40001');
    await deny(setBook(-1,2),'22023');

    await deny(fulfill('north',uuid(901),1,{campus:'south'}));
    await deny(fulfill('teacher',uuid(901)));
    await deny(fulfill('north',uuid(901),1,{actor:actors.south}));
    await deny(fulfill('north',uuid(901),1,{workspace:otherSchool}),'40001');
    await deny(fulfill('north',uuid(901),2),'40001');
    await fulfill('north',uuid(901));
    assert.equal((await getItem(uniform)).sizes[1].quantity,6);
    assert.equal((await getItem(book)).quantity,4);
    await fulfill('north',uuid(901));
    await fulfill('both',uuid(901)); // Another staff member retrying also cannot deduct twice.
    assert.equal((await getItem(book)).quantity,4);
    assert.equal((await getItem(uniform)).sizes[1].quantity,6);
    await deny(setBook(5,2),'40001'); // An editor opened before fulfillment cannot overwrite stock.

    // Selected size is checked independently, never borrowing another size's stock.
    await create('north',uuid(902),[line(uniform,'S',1)]);
    await deny(fulfill('north',uuid(902)),'40001');
    assert.equal((await getItem(uniform)).sizes[1].quantity,6);
    await create('north',uuid(903),[line(uniform,'M',6)]);
    await fulfill('north',uuid(903));
    assert.equal((await getItem(uniform)).sizes[1].quantity,0);
    await create('north',uuid(904),[line(uniform,'M',1)]);
    await deny(fulfill('north',uuid(904)),'40001');

    // Separate orders compete for the same remaining stock.
    await create('north',uuid(905),[line(book,null,3)]);
    await create('north',uuid(906),[line(book,null,3)]);
    const competing=await Promise.allSettled([fulfill('north',uuid(905)),fulfill('both',uuid(906))]);
    assert.equal(competing.filter(result=>result.status==='fulfilled').length,1);
    assert.equal((await getItem(book)).quantity,1);
    await create('north',uuid(907),[line(book,null,1)]);
    await Promise.all([fulfill('north',uuid(907)),fulfill('both',uuid(907))]);
    assert.equal((await getItem(book)).quantity,0);

    // Removed/renamed variants and archived items fail without partial deductions.
    await create('north',uuid(908),[line(uniform,'M',1)]);
    const current=await getItem(uniform);
    await catalogue('north',uniform,'uniform','House jersey',[size('L',10,2)],{},current.revision);
    await deny(fulfill('north',uuid(908)),'40001');
    assert.equal((await getItem(uniform)).sizes[0].quantity,10);
    await create('north',uuid(909),[line(uniform,'L',1)]);
    const renamed=await getItem(uniform);
    await catalogue('north',uniform,null,null,null,{},renamed.revision,true);
    await deny(fulfill('north',uuid(909)),'40001');

    await deny(db.query('select quantity from public.academyos_uniform_book_store_items'));
    await db.exec('reset role; set role authenticated');
    await deny(fulfill('north',uuid(907)));
    await deny(setBook(10,4));
    await db.exec('reset role; set role anon');
    await deny(fulfill('north',uuid(907)));
    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where user_id=$1",[actors.north]);
    await db.exec('set role service_role');
    await deny(fulfill('north',uuid(907)));
    console.log('Stock fulfillment checks passed, including rollback, size checks, legacy orders, retries, competing requests and scope.');
  } finally { await db.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
