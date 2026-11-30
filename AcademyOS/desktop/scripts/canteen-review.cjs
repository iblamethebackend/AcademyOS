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
  medical: {actor: uuid(500), role: 'Medical Room'},
};
const configuration = {
  members: Object.entries(staff).map(([id,{role}]) => ({
    id, role, email: id+'@test.example', status: id==='pending'?'Invited':'Active',
  })),
  campuses: [
    {id:'north',name:'North',staffIds:['north','both','teacher','owner','pending','medical']},
    {id:'south',name:'South',staffIds:['south'],inChargeId:'both'},
  ],
  classes:[
    {id:'class-north',campusId:'north',studentIds:['student-north','student-clear']},
    {id:'class-south',campusId:'south',studentIds:['student-south']},
  ],
  students:[
    {id:'student-north',name:'Asha North',admissionNo:'N01'},
    {id:'student-south',name:'Asha South',admissionNo:'S01'},
    {id:'student-clear',name:'Bela North',admissionNo:'N02'},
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
    for (const [file,helper] of [
      ['20261126021900_shared_approvals.sql','academyos_approval_campuses'],
      ['20261126012000_school_certificates.sql','academyos_certificate_campus'],
      ['20261130160000_medical_room.sql','academyos_medical_staff_scope'],
    ]) {
      const sql=readFileSync('supabase/migrations/'+file,'utf8');
      const start=sql.indexOf('create function public.'+helper+'(');
      assert.ok(start>=0,helper);
      await db.exec(sql.slice(start,sql.indexOf('$$;',start)+3));
    }
    await db.exec(readFileSync('supabase/migrations/20261130180000_medical_care_alerts.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202120000_canteen.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202130000_canteen_orders.sql','utf8'));
    await db.exec(readFileSync('supabase/migrations/20261202140000_canteen_allergen_warnings.sql','utf8'));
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
    const readOrders=(member,{campus='north',view='open',page=0,...scope}={})=>
      rpc(member,'read_canteen_orders',[campus,view,page],scope);
    const items=[{name:'Pulao',quantity:2},{name:'Curd',quantity:1}];
    const order=(member,{campus='north',id=uuid(100),reference='Counter slip 12',lines=items,...scope}={})=>
      rpc(member,'create_canteen_order',[campus,id,reference,lines],scope);
    const setStatus=(member,status,{campus='north',id=uuid(100),expected=1,...scope}={})=>
      rpc(member,'update_canteen_order_status',[campus,id,expected,status],scope);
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

    await deny(readOrders('north',{campus:'south'}));
    await deny(readOrders('unassigned'));
    await deny(readOrders('teacher'));
    await deny(readOrders('owner'));
    await deny(order('south'));
    await deny(setStatus('south','ready'));
    for (const invalid of [[],[null],[{name:'Rice',quantity:1.5}],[{name:'Rice',quantity:'2'}],
      [{name:'Rice',quantity:2,price:50}],[{name:'Rice',quantity:0}],
      Array.from({length:21},()=>({name:'Rice',quantity:1}))]) {
      await deny(order('north',{lines:invalid}),'22023');
    }
    await deny(setStatus('north','unknown'),'22023');

    await order('north');
    await order('north');
    await order('north',{id:uuid(101),reference:'Counter slip 13'});
    await order('south',{campus:'south',id:uuid(102),reference:'South canteen order'});
    await deny(order('north',{reference:'Changed reference'}),'40001');
    const queue=await readOrders('north');
    assert.equal(queue.openCount,2);
    assert.deepEqual(queue.orders.map(row=>row.id),[uuid(100),uuid(101)]);
    assert.deepEqual(queue.orders[0].items,items);
    assert.equal(queue.orders[0].status,'pending');
    assert.deepEqual((await readOrders('both',{campus:'south'})).orders.map(row=>row.id),[uuid(102)]);
    assert.deepEqual((await readOrders('north',{workspace:otherSchool})).orders,[]);
    await deny(setStatus('south','ready',{campus:'south'}),'40001');
    await deny(setStatus('north','ready',{workspace:otherSchool}),'40001');

    await setStatus('both','preparing');
    await setStatus('both','preparing');
    await deny(setStatus('north','ready'),'40001');
    await setStatus('north','ready',{expected:2});
    assert.equal((await readOrders('north')).orders[0].status,'ready');
    await setStatus('north','completed',{expected:3});
    await setStatus('north','completed',{expected:3});
    await deny(setStatus('north','pending',{expected:4}),'40001');
    await setStatus('north','cancelled',{id:uuid(101)});
    assert.deepEqual(await readOrders('north'),{openCount:0,orders:[],hasMore:false});
    const history=await readOrders('north',{view:'closed'});
    assert.deepEqual(history.orders.map(row=>[row.id,row.status,row.revision]),
      [[uuid(101),'cancelled',2],[uuid(100),'completed',4]]);
    assert.deepEqual(history.orders[1].items,items);
    assert.deepEqual((await read('north')).stock,firstPage.stock);

    for (let index=0;index<25;index++) {
      await order('north',{id:uuid(200+index),reference:'Queue slip '+index});
    }
    const queuePage=await readOrders('north');
    assert.equal(queuePage.openCount,25);
    assert.equal(queuePage.hasMore,true);
    assert.equal(queuePage.orders.length,24);
    const nextQueuePage=await readOrders('north',{page:1});
    assert.equal(nextQueuePage.hasMore,false);
    assert.deepEqual(nextQueuePage.orders.map(row=>row.id),[uuid(224)]);

    const findStudents=(member,campus,query)=>
      rpc(member,'find_canteen_order_students',[campus,query]);
    assert.deepEqual(await findStudents('north','north','Asha'),[{id:'student-north',name:'Asha North',reference:'N01'}]);
    assert.deepEqual(await findStudents('north','north','no-match'),[]);
    await deny(findStudents('north','south','Asha'));
    await deny(findStudents('teacher','north','Asha'));

    const medical=(action,id,campus='north',student='student-north')=>
      rpc('medical','change_care_alert',[campus,student,id,action,'Private alert','Private care instructions']);
    const classify=(member,id,labels,expected=null,campus='north')=>
      rpc(member,'classify_care_alert_allergens',[campus,'student-north',id,labels,expected]);
    const alert=uuid(300),unclassified=uuid(301),withdrawn=uuid(302);
    for (const id of [alert,unclassified,withdrawn]) await medical('publish',id);
    await classify('medical',alert,['milk']);
    await classify('medical',withdrawn,['sesame']);
    await medical('withdraw',withdrawn);
    await deny(classify('north',alert,['milk'],['milk']));
    await deny(classify('medical',alert,['milk'],['milk'],'south'));
    await deny(classify('medical',alert,['milk']),'40001');
    const medicalAlerts=await rpc('medical','read_medical_care_alerts',['north','student-north',0]);
    assert.deepEqual(medicalAlerts.records.find(item=>item.id===alert).canteenAllergens,['milk']);

    await dish('north',{id:uuid(303),name:'Porridge',meal:'breakfast',allergens:['milk']});
    await dish('north',{id:uuid(304),name:'Blend',meal:'breakfast',allergens:['milk']});
    await dish('north',{id:uuid(305),name:'Blend',meal:'snack',allergens:[]});
    const linkedId=uuid(310),cleanId=uuid(311);
    const linkedLines=['porridge','Sesame noodles','Off-menu item','Blend'].map(name=>({name,quantity:1}));
    const recordStudent=(member,{id=linkedId,student='student-north',lines=linkedLines,prior=null,campus='north',...scope}={})=>
      rpc(member,'record_student_canteen_order',[campus,id,'Student order',lines,student,today,prior],scope);
    const changeStudentStatus=(member,status,{id=linkedId,expected=1,prior=null,campus='north',...scope}={})=>
      rpc(member,'set_canteen_order_status',[campus,id,expected,status,prior,false],scope);
    await deny(recordStudent('north',{student:'student-south'}));
    await deny(recordStudent('north',{campus:'south'}));
    await deny(recordStudent('north',{workspace:otherSchool,student:'not-in-roster'}));
    const firstReview=await recordStudent('north');
    assert.equal(firstReview.saved,false);
    assert.equal(firstReview.review.unclassified,true);
    assert.deepEqual(firstReview.review.items,[
      {position:1,name:'porridge',matches:['milk'],unverified:false},
      {position:3,name:'Off-menu item',matches:[],unverified:true},
      {position:4,name:'Blend',matches:['milk'],unverified:true},
    ]);
    assert.equal((await recordStudent('both',{prior:firstReview.review.id})).saved,false);
    assert.equal((await recordStudent('north',{prior:firstReview.review.id,
      lines:linkedLines.slice(1)})).saved,false);
    await classify('medical',unclassified,[]);
    const refreshed=await recordStudent('north',{prior:firstReview.review.id});
    assert.equal(refreshed.saved,false);
    assert.equal(refreshed.review.unclassified,false);
    assert.deepEqual(await recordStudent('north',{prior:refreshed.review.id}),{saved:true});
    assert.deepEqual(await recordStudent('north',{prior:refreshed.review.id}),{saved:true});

    const linkedQueue=(await readOrders('north',{page:1})).orders.find(row=>row.id===linkedId);
    assert.ok(linkedQueue);
    assert.ok(!('studentId' in linkedQueue) && !('review' in linkedQueue));
    await deny(setStatus('north','ready',{id:linkedId}),'40001');
    await deny(changeStudentStatus('south','ready',{campus:'south'}),'40001');
    const ready=await changeStudentStatus('north','ready',{prior:refreshed.review.id});
    assert.equal(ready.saved,false);
    assert.equal(ready.review.items[0].matches[0],'milk');
    await medical('withdraw',alert);
    const withdrawnReview=await changeStudentStatus('north','ready',{prior:ready.review.id});
    assert.equal(withdrawnReview.saved,false);
    assert.deepEqual(withdrawnReview.review.items.map(item=>item.position),[3,4]);
    assert.deepEqual(await changeStudentStatus('north','ready',{prior:withdrawnReview.review.id}),{saved:true});

    const clean=await recordStudent('north',{id:cleanId,student:'student-clear',lines:[{name:'Plain rice',quantity:1}]});
    assert.equal(clean.saved,false);
    assert.equal(clean.review.unclassified,false);
    assert.deepEqual(clean.review.items,[]);
    await deny(db.query('select * from public.academyos_canteen_allergen_access_log'));
    await deny(db.query('select canteen_allergens from public.academyos_care_alerts'));
    await db.exec('reset role');
    const audit=(await db.query('select purpose,actor_id,order_id,student_ids,alert_ids from public.academyos_canteen_allergen_access_log order by occurred_at')).rows;
    assert.deepEqual(audit.filter(row=>row.purpose==='student_lookup').map(row=>row.student_ids),[['student-north'],[]]);
    assert.ok(audit.some(row=>row.order_id===linkedId && row.actor_id===staff.north.actor
      && row.alert_ids.includes(alert) && row.alert_ids.includes(unclassified)));
    assert.ok(audit.every(row=>!row.alert_ids.includes(withdrawn)));
    assert.ok(audit.some(row=>row.order_id===cleanId && row.alert_ids.length===0));
    const classification=(await db.query("select actor_id from public.academyos_care_alert_audit where purpose='classify_allergens'")).rows;
    assert.equal(classification.length,3);
    assert.ok(classification.every(row=>row.actor_id===staff.medical.actor));
    await db.exec('set role service_role');

    await db.exec('reset role; set role authenticated');
    await deny(db.query('select * from public.academyos_canteen_orders'));
    await deny(readOrders('north'));
    await deny(findStudents('north','north','Asha'));
    await deny(recordStudent('north'));
    await deny(order('north'));
    await deny(db.query('select * from public.academyos_canteen_dishes'));
    await deny(db.query('select * from public.academyos_canteen_stock'));
    await deny(read('north'));
    await db.exec('reset role; set role anon');
    await deny(read('north'));
    await deny(readOrders('north'));
    await db.exec('reset role');

    configuration.campuses[0].staffIds = ['both','teacher','owner'];
    await db.query('update public.academyos_workspaces set configuration=$2,revision=2 where id=$1',[school,configuration]);
    await db.exec('set role service_role');
    await deny(read('north'),'40001');
    await deny(stock('north',{revision:2}));
    assert.equal((await read('north',{revision:2})).campusId,null);
    await deny(readOrders('north',{revision:2}));
    await deny(setStatus('north','ready',{revision:2}));
    console.log('Canteen database checks passed.');
  } finally {
    await db.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1});
