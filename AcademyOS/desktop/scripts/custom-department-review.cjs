const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {dirname,join} = require('node:path');
const pgliteModule = process.env.PGLITE_MODULE || '@electric-sql/pglite';
const {PGlite} = require(pgliteModule);
const {btree_gist} = require(join(dirname(require.resolve(pgliteModule)),'contrib','btree_gist.cjs'));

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
  const db=new PGlite({extensions:{btree_gist}});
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

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261202230000_custom_department_inventory.sql','utf8'));
    const configured=structuredClone(config);
    configured.departments[0].customTools.inventory='Supply cupboard';
    configured.departments[1].customTools={inventory:'Office stock'};
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,configured]);
    await setConfig(configured,7);
    const stockCampus={revision:7},southCampus={revision:7,member:'south',campus:'south'};
    const officeCampus={revision:7,member:'otherDept'},otherSchool={workspace:other,revision:1};
    const item=uuid(300),atMinimum=uuid(301),archived=uuid(302),southStock=uuid(303),officeStock=uuid(304),otherStock=uuid(306);
    const stock=(id,expected,options=stockCampus,{quantity=2,minimum=5,condition='good',status='active'}={})=>
      rpc('save_custom_department_record',['inventory',id,expected,'Tripod','AV-02','',status,null,quantity,minimum,condition],options);
    const inventory=(options=stockCampus,query='',page=0)=>read(options,'inventory',query,page);
    assert.equal((await read(stockCampus,'requests')).records[0].status,'resolved');
    assert.equal((await read(stockCampus,'register')).records.length,24);
    await save(uuid(305),0,{},stockCampus);
    assert.equal((await read(stockCampus)).counts.lowStock,0);
    await deny(stock(item,0,stockCampus,{quantity:-1}),'22023');
    await deny(stock(item,0,stockCampus,{minimum:null}),'22023');
    await deny(stock(item,0,stockCampus,{condition:'unknown'}),'22023');
    await deny(stock(item,0,stockCampus,{status:'new'}),'22023');
    await deny(stock(item,0,{...ownerOnly,revision:7}));
    await deny(stock(item,0,{...stockCampus,campus:'south'}));
    await deny(stock(item,0,{...stockCampus,member:'pending'}));
    await deny(inventory({...stockCampus,campus:'south'}));
    await deny(inventory({...ownerOnly,revision:7}));
    await stock(item,0);
    await stock(item,0);
    await stock(atMinimum,0,stockCampus,{quantity:5});
    await stock(archived,0,stockCampus,{quantity:0,status:'archived'});
    await stock(southStock,0,southCampus);
    await stock(officeStock,0,officeCampus);
    await stock(otherStock,0,otherSchool);
    for(const otherId of [southStock,officeStock,otherStock])await deny(stock(otherId,1),'40001');
    assert.deepEqual((await inventory(otherSchool)).records.map(row=>row.id),[otherStock]);
    const noCampusStock=await inventory({revision:7,member:'noCampus',campus:null});
    assert.deepEqual(noCampusStock.records,[]);
    assert.equal(noCampusStock.counts.lowStock,0);
    assert.equal((await read(officeCampus)).tool,'inventory');
    assert.deepEqual((await inventory(officeCampus)).records.map(row=>row.id),[officeStock]);
    assert.deepEqual((await inventory(southCampus)).records.map(row=>row.id),[southStock]);
    const snapshot=await inventory();
    assert.equal(snapshot.counts.lowStock,1);
    assert.equal(snapshot.records[0].id,item);
    assert.deepEqual(snapshot.records[0].stock,{quantity:2,minimum:5,condition:'good',low:true});
    assert.equal(snapshot.records[0].revision,1);
    assert.equal((await inventory(stockCampus,'missing')).counts.lowStock,1);
    assert.equal((await read(stockCampus,'register')).counts.lowStock,1);
    await stock(item,1,stockCampus,{quantity:5,condition:'fair'});
    await deny(stock(item,1,stockCampus,{quantity:1}),'40001');
    assert.equal((await inventory()).counts.lowStock,0);
    assert.equal((await inventory()).records.find(row=>row.id===item).stock.condition,'fair');
    await stock(item,2,stockCampus,{quantity:0,minimum:1,condition:'damaged'});
    await deny(db.query('select quantity from public.academyos_custom_department_records'));
    await db.exec('reset role; set role authenticated');
    await deny(inventory());
    await deny(stock(item,3));

    const inventoryDisabled=structuredClone(configured);
    delete inventoryDisabled.departments[0].customTools.inventory;
    await setConfig(inventoryDisabled,8);
    assert.equal((await read({revision:8})).counts.lowStock,0);
    await deny(inventory({revision:8}));
    await deny(stock(item,3,{revision:8}));
    await setConfig(configured,9);
    assert.equal((await inventory({revision:9})).counts.lowStock,1);
    assert.equal((await inventory({revision:9})).records[0].stock.condition,'damaged');
    const noNorth=structuredClone(configured);
    noNorth.campuses[0].staffIds=noNorth.campuses[0].staffIds.filter(member=>member!=='north');
    await setConfig(noNorth,10);
    await deny(inventory({revision:10}));
    console.log('Inventory upgrade, stock validation, low-stock counts, assignment boundaries and disable/re-enable passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203000000_custom_department_issue_return.sql','utf8'));
    const withLoans=structuredClone(configured);
    withLoans.departments[0].customTools.loans='Equipment loans';
    withLoans.departments[1].customTools.loans='Office loans';
    withLoans.school={timezone:'Asia/Kolkata'};
    await setConfig(withLoans,11);
    const loanCampus={revision:11};
    const southLoanCampus={...southCampus,revision:11};
    const officeLoanCampus={...officeCampus,revision:11};
    const itemNow=async id=>(await inventory(loanCampus)).records.find(row=>row.id===id);
    const loanList=(opts=loanCampus,query='')=>read(opts,'loans',query);
    const today=(await loanList()).today;
    assert.match(today,/^\d{4}-\d{2}-\d{2}$/);
    const loanId=uuid(400),southLoan=uuid(401),officeLoan=uuid(402),unavailableId=uuid(403);
    const issue=(id,itemId,opts=loanCampus,{quantity=2,kind='class',recipient='Class 7B',due=today}={})=>
      rpc('move_custom_department_stock',['issue',id,itemId,kind,recipient,quantity,due],opts);
    const returnLoan=(id,opts=loanCampus)=>rpc('move_custom_department_stock',['return',id,null,null,null,null,null],opts);
    await deny(issue(unavailableId,atMinimum,loanCampus,{quantity:6}),'40001');
    await deny(issue(unavailableId,archived),'40001');
    await deny(issue(unavailableId,atMinimum,loanCampus,{quantity:0}),'22023');
    await deny(issue(unavailableId,atMinimum,loanCampus,{due:'2000-01-01'}),'22023');
    await deny(issue(unavailableId,atMinimum,loanCampus,{kind:'unknown'}),'22023');
    await deny(issue(unavailableId,atMinimum,loanCampus,{recipient:'  '}),'22023');
    await deny(issue(unavailableId,southStock),'40001');
    await deny(issue(unavailableId,officeStock),'40001');
    await deny(issue(unavailableId,otherStock),'40001');
    await deny(issue(unavailableId,atMinimum,{...ownerOnly,revision:11}));
    await deny(issue(unavailableId,atMinimum,{...loanCampus,campus:'south'}));
    assert.equal((await itemNow(atMinimum)).stock.quantity,5);
    await issue(loanId,atMinimum);
    await issue(loanId,atMinimum);
    await deny(issue(loanId,atMinimum,loanCampus,{quantity:3}),'40001');
    await deny(issue(loanId,item),'40001');
    await deny(stock(atMinimum,1,loanCampus,{quantity:10}),'40001');
    const issued=(await itemNow(atMinimum));
    assert.equal(issued.stock.quantity,3);
    assert.equal(issued.revision,2);
    await deny(stock(atMinimum,issued.revision,loanCampus,{status:'archived'}),'40001');
    await deny(stock(atMinimum,issued.revision,loanCampus,{quantity:2147483647}),'22023');
    await issue(southLoan,southStock,southLoanCampus,{kind:'event',recipient:'Sports day',quantity:1});
    await issue(officeLoan,officeStock,officeLoanCampus,{kind:'person',recipient:'Staff member',quantity:1});
    await deny(returnLoan(southLoan),'40001');
    await deny(returnLoan(officeLoan),'40001');
    await deny(loanList({...loanCampus,campus:'south'}));
    assert.deepEqual((await loanList()).records.map(row=>row.id),[loanId]);
    assert.deepEqual((await loanList(southLoanCampus)).records.map(row=>row.id),[southLoan]);
    assert.equal((await loanList(officeLoanCampus)).records[0].loan.recipientType,'person');
    assert.equal((await loanList(loanCampus,'Class 7B')).counts.issued,1);
    assert.equal((await loanList(loanCampus,'Class 7B')).records[0].loan.overdue,false);
    assert.equal((await inventory(loanCampus)).counts.issued,1);
    await db.exec('reset role');
    await db.query("update public.academyos_custom_department_loans set due_on=$2::date-1 where id=$1",[loanId,today]);
    await db.exec('set role service_role');
    assert.equal((await loanList()).counts.overdue,1);
    assert.equal((await loanList()).records[0].loan.overdue,true);
    const withoutLoans=structuredClone(withLoans);
    delete withoutLoans.departments[0].customTools.loans;
    await deny(setConfig(withoutLoans,12),'P0001');
    await db.exec('set role service_role');
    await deny(db.query('select * from public.academyos_custom_department_loans'));
    await db.exec('reset role; set role authenticated');
    await deny(loanList());
    await deny(returnLoan(loanId));
    await db.exec('reset role; set role service_role');
    await returnLoan(loanId);
    await returnLoan(loanId);
    assert.equal((await itemNow(atMinimum)).stock.quantity,5);
    assert.equal((await itemNow(atMinimum)).revision,3);
    const returned=(await loanList());
    assert.equal(returned.counts.issued,0);
    assert.equal(returned.counts.overdue,0);
    assert.equal(returned.records[0].status,'returned');
    assert.equal(returned.records[0].loan.returnedOn,today);
    // A second campus in the same department must also return its stock before shutdown.
    await deny(setConfig(withoutLoans,12),'P0001');
    await db.exec('set role service_role');
    await returnLoan(southLoan,southLoanCampus);
    await setConfig(withoutLoans,12);
    await deny(loanList({revision:12}));
    await deny(issue(unavailableId,atMinimum,{revision:12}));
    await setConfig(withLoans,13);
    assert.equal((await loanList({revision:13})).records[0].status,'returned');
    console.log('Issue and Return scope, stock guards, idempotency, overdue status and history passed.');

    await returnLoan(officeLoan,{...officeLoanCampus,revision:13});
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203010000_custom_department_booking_calendar.sql','utf8'));
    const withBookings=structuredClone(withLoans);
    const room=uuid(500),hall=uuid(501),southRoom=uuid(502);
    withBookings.departments[0].customTools.bookings='Reservations';
    withBookings.departments[0].bookingResources=[
      {id:room,name:'Seminar room',campusId:'north'},
      {id:hall,name:'Main hall',campusId:'north'},
      {id:southRoom,name:'South room',campusId:'south'},
    ];
    withBookings.departments[1].customTools={bookings:'Office reservations'};
    // Reusing the same resource id in another department or school must not couple their schedules.
    withBookings.departments[1].bookingResources=[{id:room,name:'Office meeting room',campusId:'north'}];
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,withBookings]);
    await setConfig(withBookings,14);
    const northCalendar={revision:14};
    const southCalendar={member:'south',campus:'south',revision:14};
    const officeCalendar={member:'otherDept',revision:14};
    const remoteCalendar={workspace:other,revision:1};
    const calendar=(opts=northCalendar,query='',page=0)=>read(opts,'bookings',query,page);
    const calendarToday=(await calendar()).today;
    const {rows:[{date:tomorrow}]}=await db.query('select ($1::date+1)::text as date',[calendarToday]);
    const book=(id,opts=northCalendar,{resource=room,date=tomorrow,start='09:00',end='10:00',title='Rehearsal'}={})=>
      rpc('change_custom_department_booking',['book',id,resource,title,date,start,end],opts);
    const cancel=(id,opts=northCalendar)=>
      rpc('change_custom_department_booking',['cancel_booking',id,null,null,null,null,null],opts);
    const slot=uuid(510),adjacent=uuid(511),conflict=uuid(512),another=uuid(513),afterCancel=uuid(514);
    assert.deepEqual((await calendar()).calendar.resources.map(resource=>resource.id),[hall,room]);
    assert.deepEqual((await calendar(southCalendar)).calendar.resources.map(resource=>resource.id),[southRoom]);
    assert.equal((await read(officeCalendar)).tool,'bookings');
    assert.equal((await read(northCalendar,'register')).calendar,undefined);
    const noCampusCalendar=await calendar({member:'noCampus',campus:null,revision:14});
    assert.deepEqual(noCampusCalendar.calendar.resources,[]);
    assert.deepEqual(noCampusCalendar.calendar.bookings,[]);
    await deny(calendar({...northCalendar,campus:'south'}));
    await deny(book(slot,{...northCalendar,campus:'south'}));
    await deny(book(slot,{...ownerOnly,revision:14}));
    await deny(book(slot,northCalendar,{resource:southRoom}),'40001');
    await deny(book(slot,northCalendar,{start:'10:00',end:'09:00'}),'22023');
    await deny(book(slot,northCalendar,{date:'2000-01-01'}),'22023');
    await book(slot);
    await book(slot);
    await deny(book(conflict,northCalendar,{start:'08:30',end:'09:30'}),'23P01');
    await deny(book(conflict,northCalendar,{start:'09:30',end:'10:30'}),'23P01');
    await deny(book(conflict,northCalendar,{start:'09:00',end:'10:00'}),'23P01');
    await book(adjacent,northCalendar,{start:'10:00',end:'11:00'});
    await book(another,northCalendar,{resource:hall});
    await book(uuid(515),southCalendar,{resource:southRoom});
    await book(uuid(516),officeCalendar);
    await book(uuid(517),remoteCalendar);
    await deny(cancel(slot,southCalendar),'40001');
    await deny(cancel(slot,officeCalendar),'40001');
    await deny(cancel(slot,remoteCalendar),'40001');
    assert.deepEqual((await calendar(northCalendar,'Seminar room')).calendar.bookings.map(booking=>booking.id),[slot,adjacent]);
    assert.equal((await calendar()).calendar.bookings.length,3);
    assert.equal((await calendar(southCalendar)).calendar.bookings.length,1);
    assert.equal((await calendar(officeCalendar)).calendar.bookings[0].resourceName,'Office meeting room');
    await deny(db.query('select * from public.academyos_custom_department_bookings'));
    await db.exec('reset role; set role authenticated');
    await deny(calendar());
    await deny(book(conflict));
    await deny(cancel(slot));
    await db.exec('reset role; set role service_role');
    const removedResource=structuredClone(withBookings);
    removedResource.departments[0].bookingResources.shift();
    await deny(setConfig(removedResource,15),'P0001');
    const movedResource=structuredClone(withBookings);
    movedResource.departments[0].bookingResources[0].campusId='south';
    await deny(setConfig(movedResource,15),'P0001');
    const disabledCalendar=structuredClone(withBookings);
    delete disabledCalendar.departments[0].customTools.bookings;
    await deny(setConfig(disabledCalendar,15),'P0001');
    await db.exec('set role service_role');
    await cancel(slot);
    await cancel(slot);
    await book(afterCancel,northCalendar,{start:'09:00',end:'10:00'});
    assert.deepEqual((await calendar(northCalendar,'Seminar room')).calendar.bookings.map(booking=>booking.id),[afterCancel,adjacent]);
    await cancel(afterCancel);
    await cancel(adjacent);
    await cancel(another);
    await cancel(uuid(515),southCalendar);
    await setConfig(disabledCalendar,15);
    await deny(calendar({revision:15}));
    await deny(book(conflict,{revision:15}));
    await setConfig(removedResource,16);
    assert.deepEqual((await calendar({revision:16})).calendar.resources.map(resource=>resource.id),[hall]);
    assert.deepEqual((await calendar({revision:16})).calendar.bookings,[]);
    await db.exec('reset role');
    const {rows}=await db.query('select cancelled_at,cancelled_by from public.academyos_custom_department_bookings where id=$1',[slot]);
    assert.ok(rows[0].cancelled_at);
    assert.equal(rows[0].cancelled_by,actors.north);
    console.log('Booking Calendar upgrade, overlap exclusion, adjacent slots, cancellation and campus isolation passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203020000_custom_department_pipeline.sql','utf8'));
    const withPipeline=structuredClone(removedResource);
    const [newStage,reviewStage,doneStage]=[uuid(600),uuid(601),uuid(602)];
    const stages=[{id:newStage,name:'New'},{id:reviewStage,name:'In review'},{id:doneStage,name:'Done'}];
    withPipeline.departments[0].customTools.pipeline='Case pipeline';
    withPipeline.departments[0].pipelineStages=stages;
    withPipeline.departments[1].customTools.pipeline='Office pipeline';
    withPipeline.departments[1].pipelineStages=stages;
    const remoteWithPipeline=structuredClone(withPipeline);
    remoteWithPipeline.departments[0].bookingResources=withBookings.departments[0].bookingResources;
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,remoteWithPipeline]);
    await setConfig(withPipeline,17);
    const northPipeline={revision:17},southPipeline={...southCalendar,revision:17};
    const officePipeline={...officeCalendar,revision:17},remotePipeline={workspace:other,revision:1};
    const pipeline=(opts=northPipeline,query='',page=0)=>read(opts,'pipeline',query,page);
    const change=(id,stage,expected,opts=northPipeline,title=null,reference=null)=>
      rpc('change_custom_department_case',[id,stage,expected,title,reference],opts);
    const add=(id,opts=northPipeline,stage=newStage,title='Example case')=>change(id,stage,0,opts,title,'CASE-01');
    const [caseId,southCase,officeCase,otherCase]=[uuid(610),uuid(611),uuid(612),uuid(613)];
    assert.deepEqual((await pipeline()).pipelineStages.map(stage=>stage.count),[0,0,0]);
    assert.equal((await read(northPipeline,'register')).pipelineStages,undefined);
    assert.deepEqual((await pipeline({member:'noCampus',campus:null,revision:17})).records,[]);
    await deny(pipeline({...northPipeline,campus:'south'}));
    await deny(add(caseId,{...northPipeline,campus:'south'}));
    await deny(add(caseId,{...ownerOnly,revision:17}));
    await deny(add(caseId,northPipeline,uuid(999)),'22023');
    await deny(add(caseId,northPipeline,newStage,'  '),'22023');
    await add(caseId);
    await add(caseId);
    await deny(add(caseId,northPipeline,doneStage),'40001');
    await add(southCase,southPipeline,reviewStage);
    await add(officeCase,officePipeline,doneStage);
    await add(otherCase,remotePipeline);
    for(const id of [southCase,officeCase,otherCase])await deny(change(id,reviewStage,1),'40001');
    assert.deepEqual((await pipeline()).records.map(row=>row.id),[caseId]);
    assert.deepEqual((await pipeline(southPipeline)).records.map(row=>row.id),[southCase]);
    assert.deepEqual((await pipeline(officePipeline)).records.map(row=>row.id),[officeCase]);
    assert.deepEqual((await pipeline(remotePipeline)).records.map(row=>row.id),[otherCase]);
    assert.deepEqual((await pipeline()).pipelineStages.map(stage=>stage.count),[1,0,0]);
    await change(caseId,reviewStage,1);
    await change(caseId,reviewStage,1);
    await deny(change(caseId,doneStage,1),'40001');
    assert.equal((await pipeline()).records[0].revision,2);
    assert.deepEqual((await pipeline()).pipelineStages.map(stage=>stage.count),[0,1,0]);
    await deny(save(caseId,2,{tool:'pipeline',status:doneStage},northPipeline));
    assert.deepEqual((await pipeline(northPipeline,'case-01')).records.map(row=>row.id),[caseId]);
    const noMatch=await pipeline(northPipeline,'no match');
    assert.deepEqual(noMatch.records,[]);
    assert.deepEqual(noMatch.pipelineStages.map(stage=>stage.count),[0,1,0]);
    for(let n=0;n<24;n++)await add(uuid(620+n));
    assert.equal((await pipeline()).records.length,24);
    assert.equal((await pipeline()).hasMore,true);
    const nextPage=await pipeline(northPipeline,'',1);
    assert.equal(nextPage.records.length,1);
    assert.deepEqual(nextPage.pipelineStages.map(stage=>stage.count),[24,1,0]);
    const removedStage=structuredClone(withPipeline);
    removedStage.departments[0].pipelineStages=stages.filter(stage=>stage.id!==reviewStage);
    await deny(setConfig(removedStage,18),'P0001');
    const reordered=structuredClone(withPipeline);
    reordered.departments[0].pipelineStages=[{id:reviewStage,name:'Review'},{id:newStage,name:'Intake'}];
    await setConfig(reordered,18);
    const inOrder=await pipeline({revision:18});
    assert.deepEqual(inOrder.pipelineStages.map(stage=>[stage.name,stage.count]),[['Review',1],['Intake',24]]);
    await deny(change(caseId,doneStage,2,{revision:18}),'22023');
    await deny(change(caseId,newStage,2,northPipeline),'40001');
    await db.exec('reset role; set role authenticated');
    await deny(pipeline({revision:18}));
    await deny(change(caseId,newStage,2,{revision:18}));
    const pausedPipeline=structuredClone(reordered);
    delete pausedPipeline.departments[0].customTools.pipeline;
    await setConfig(pausedPipeline,19);
    await deny(pipeline({revision:19}));
    await deny(change(caseId,newStage,2,{revision:19}));
    await setConfig(reordered,20);
    assert.equal((await pipeline({revision:20},'Example case',1)).records[0].status,reviewStage);
    const onlyPipeline=structuredClone(reordered);
    onlyPipeline.departments[0].customTools={pipeline:'Case pipeline'};
    await setConfig(onlyPipeline,21);
    assert.equal((await read({revision:21})).tool,'pipeline');
    console.log('Pipeline stage order, scoped counts, revision conflicts, removal protection and case preservation passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203030000_custom_department_request_approvals.sql','utf8'));
    const reviewer=uuid(700);
    await db.query("insert into public.academyos_invitations values($1,$3,'reviewer','reviewer@test.example','accepted'),($2,$3,'reviewer','reviewer@test.example','accepted')",[school,other,reviewer]);
    const approvalConfig=structuredClone(reordered);
    approvalConfig.members.push({id:'reviewer',name:'Maya Rao',email:'reviewer@test.example',departmentId:'activities',
      role:'Department staff',status:'Active'});
    approvalConfig.members.find(member=>member.id==='north').name='Aarav Shah';
    approvalConfig.campuses[0].staffIds.push('reviewer','south');
    approvalConfig.campuses[1].staffIds=['reviewer','north'];
    approvalConfig.departments[0].customTools.approvals='Request Approvals';
    approvalConfig.departments[0].requestApproverIds=['north','reviewer','otherDept','pending','owner'];
    approvalConfig.departments[1].customTools.requests='Office requests';
    approvalConfig.departments[1].customTools.approvals='Office approvals';
    approvalConfig.departments[1].requestApproverIds=['otherDept'];
    const otherSchoolConfig=structuredClone(remoteWithPipeline);
    otherSchoolConfig.members=approvalConfig.members;
    otherSchoolConfig.campuses=approvalConfig.campuses;
    otherSchoolConfig.departments[0].customTools.approvals='Request Approvals';
    otherSchoolConfig.departments[0].requestApproverIds=['reviewer'];
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,otherSchoolConfig]);
    await setConfig(approvalConfig,22);
    const northApprovals={revision:22};
    const northReviewer={...northApprovals,member:'reviewer',actor:reviewer};
    const northRequester={...northApprovals,member:'south'};
    const southApprovals={...northApprovals,campus:'south'};
    const remoteApprovals={workspace:other,revision:1};
    const officeApprovals={...northApprovals,member:'otherDept'};
    const inbox=(opts=northApprovals,tab='pending',page=0)=>
      rpc('read_custom_department_request_approvals',[tab,page],opts);
    const submit=(id,opts=northApprovals,title='Reserve rehearsal supplies')=>
      rpc('change_custom_department_request_approval',['submit',id,title,'Check the stock first.',null,null],opts);
    const decide=(id,decision,comment,opts=northReviewer)=>
      rpc('change_custom_department_request_approval',['decide',id,null,null,decision,comment],opts);
    const [approvedRequest,declinedRequest,otherCampusRequest,otherSchoolRequest]=[uuid(701),uuid(702),uuid(703),uuid(704)];
    const tab=await read(northApprovals,'approvals');
    assert.equal(tab.tool,'approvals');
    assert.deepEqual(tab.records,[]);
    assert.equal((await inbox(northRequester)).canReview,false);
    assert.equal((await inbox(northReviewer)).canReview,true);
    assert.equal((await inbox(officeApprovals)).canSubmit,false);
    await deny(submit(uuid(705),officeApprovals));
    await deny(inbox({...northApprovals,member:'pending'}));
    await deny(inbox({...ownerOnly,revision:22}));
    await deny(inbox({...northApprovals,member:'noCampus'}));
    await deny(inbox(northApprovals,'invalid tab'),'22023');
    await deny(submit(uuid(705),northApprovals,'  '),'22023');
    await submit(approvedRequest);
    await submit(approvedRequest);
    await deny(submit(approvedRequest,northApprovals,'Changed title'),'40001');
    await submit(declinedRequest,northRequester,'Room access');
    await submit(otherCampusRequest,southApprovals);
    await submit(otherSchoolRequest,remoteApprovals);
    assert.deepEqual((await inbox()).rows.map(row=>row.id).sort(),[approvedRequest,declinedRequest]);
    assert.deepEqual((await inbox(southApprovals)).rows.map(row=>row.id),[otherCampusRequest]);
    assert.deepEqual((await inbox(remoteApprovals)).rows.map(row=>row.id),[otherSchoolRequest]);
    assert.equal((await inbox(officeApprovals)).pendingCount,0);
    assert.equal((await inbox()).rows.find(row=>row.id===approvedRequest).canDecide,false);
    assert.equal((await inbox(northReviewer)).rows.find(row=>row.id===approvedRequest).canDecide,true);
    assert.equal((await read(northApprovals,'requests')).counts.open,2);
    await deny(decide(approvedRequest,'approved','Looks good.',northApprovals));
    await deny(decide(approvedRequest,'approved','Looks good.',northRequester));
    await deny(decide(otherCampusRequest,'approved','Looks good.'),'40001');
    await deny(decide(otherSchoolRequest,'approved','Looks good.'),'40001');
    await deny(decide(approvedRequest,'approved',' \n\t '),'22023');
    await deny(decide(approvedRequest,'declined','x'.repeat(601)),'22023');
    await deny(save(approvedRequest,1,{tool:'requests',status:'resolved'},northApprovals));
    await deny(save(uuid(705),0,{tool:'requests',status:'approved'},northApprovals),'22023');
    await decide(approvedRequest,'approved','Stock is available.\nReserve two crates.');
    await decide(approvedRequest,'approved','Stock is available.\nReserve two crates.');
    await deny(decide(approvedRequest,'declined','Changed my mind.'),'40001');
    await decide(declinedRequest,'declined','The room is in use.');
    const history=await inbox(northApprovals,'history');
    assert.equal(history.pendingCount,0);
    assert.equal(history.historyCount,2);
    assert.ok(history.rows.every(row=>row.decisionBy==='Maya Rao'&&row.decidedAt&&row.submittedAt&&!row.canDecide));
    const approved=history.rows.find(row=>row.id===approvedRequest);
    assert.equal(approved.status,'approved');
    assert.equal(approved.requestedBy,'Aarav Shah');
    assert.equal(approved.comment,'Stock is available.\nReserve two crates.');
    assert.equal(history.rows.find(row=>row.id===declinedRequest).status,'declined');
    await deny(save(approvedRequest,2,{tool:'requests',status:'new'},northApprovals));
    const tracker=await read(northApprovals,'requests');
    assert.equal(tracker.counts.open,0);
    assert.equal(tracker.records.find(row=>row.id===approvedRequest).status,'approved');
    assert.equal(tracker.records.find(row=>row.id===approvedRequest).revision,2);
    for(let n=0;n<25;n++)await submit(uuid(710+n));
    assert.equal((await inbox()).pendingCount,25);
    assert.equal((await inbox()).hasMore,true);
    assert.equal((await inbox(northApprovals,'pending',1)).rows.length,1);
    await deny(db.query('select * from public.academyos_custom_department_request_approvals'));
    await db.exec('reset role; set role authenticated');
    await deny(inbox());
    await deny(decide(uuid(710),'approved','OK'));
    const movedReviewer=structuredClone(approvalConfig);
    movedReviewer.campuses[0].staffIds=movedReviewer.campuses[0].staffIds.filter(id=>id!=='reviewer');
    await setConfig(movedReviewer,23);
    await deny(decide(uuid(710),'approved','OK',{...northReviewer,revision:23}));
    assert.equal((await inbox({revision:23})).canSubmit,false);
    await deny(submit(uuid(705),{revision:23}));
    const unassignedReviewer=structuredClone(approvalConfig);
    unassignedReviewer.departments[0].requestApproverIds=['north'];
    await setConfig(unassignedReviewer,24);
    assert.equal((await inbox({...northReviewer,revision:24})).canReview,false);
    await deny(decide(uuid(710),'approved','OK',{...northReviewer,revision:24}));
    const disabledApprovals=structuredClone(approvalConfig);
    delete disabledApprovals.departments[0].customTools.approvals;
    await setConfig(disabledApprovals,25);
    await deny(inbox({revision:25},'history'));
    await setConfig(approvalConfig,26);
    assert.equal((await inbox({revision:26},'history')).historyCount,2);
    assert.equal((await inbox({revision:26})).pendingCount,25);
    console.log('Request Approvals campus scope, designated reviewer, mandatory decisions, idempotency and tracker preservation passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203040000_custom_department_ticketing.sql','utf8'));
    const ticketConfig=structuredClone(approvalConfig);
    for (const department of ticketConfig.departments) department.customTools.tickets='Ticketing';
    // South has a separate assignment. Keep the other reviewer on both campuses.
    ticketConfig.campuses[0].staffIds=ticketConfig.campuses[0].staffIds.filter(id=>id!=='south');
    ticketConfig.campuses[1].staffIds=ticketConfig.campuses[1].staffIds.filter(id=>id!=='north');
    const remoteTicketConfig=structuredClone(otherSchoolConfig);
    remoteTicketConfig.departments[0].customTools.tickets='Ticketing';
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,remoteTicketConfig]);
    await setConfig(ticketConfig,27);

    const northTickets={revision:27};
    const southTickets={...northTickets,member:'south',campus:'south'};
    const officeTickets={...northTickets,member:'otherDept'};
    const outsideSchool={workspace:other,revision:1};
    const tickets=(opts=northTickets,query='',page=0)=>read(opts,'tickets',query,page);
    const ticket=(id,expected=0,options=northTickets,values={})=>{
      const {title='Projector fault',description='The projector goes dark after startup.',priority='urgent',
        status='open',assignee=null,resolution=null}=values;
      return rpc('save_custom_department_ticket',[id,expected,title,description,priority,status,assignee,resolution],options);
    };
    const [projector,printer,otherCampusTicket,officeTicket,remoteTicket,invalidTicket]=[uuid(750),uuid(751),uuid(752),uuid(753),uuid(754),uuid(755)];
    const emptyTickets=await tickets();
    assert.deepEqual(emptyTickets.ticketAssignees.map(person=>person.id).sort(),['north','reviewer']);
    assert.equal(emptyTickets.counts.openTickets,0);
    assert.equal(emptyTickets.counts.urgentTickets,0);
    assert.deepEqual((await tickets({member:'noCampus',campus:null,revision:27})).ticketAssignees,[]);
    await deny(tickets({...northTickets,campus:'south'}), '42501');
    await deny(ticket(projector,0,{...ownerOnly,revision:27}));
    await deny(ticket(projector,0,{...northTickets,campus:'south',member:'reviewer',actor:actors.north}));
    await deny(ticket(invalidTicket,0,northTickets,{description:'   \n '}),'22023');
    await deny(ticket(invalidTicket,0,northTickets,{priority:'critical'}),'22023');
    await deny(ticket(invalidTicket,0,northTickets,{status:'resolved',resolution:'Fixed'}),'22023');
    for(const assignee of ['south','otherDept','pending','noCampus','owner']){
      await deny(ticket(invalidTicket,0,northTickets,{assignee}),'22023');
    }

    await ticket(projector,0,northTickets,{assignee:'reviewer'});
    await ticket(projector,0,northTickets,{assignee:'reviewer'});
    await ticket(printer,0,northTickets,{title:'Printer jam',priority:'low'});
    await ticket(otherCampusTicket,0,southTickets,{assignee:'south'});
    await ticket(officeTicket,0,officeTickets,{assignee:'otherDept'});
    await ticket(remoteTicket,0,outsideSchool,{assignee:'reviewer'});
    assert.deepEqual((await tickets()).records.map(row=>row.id),[projector,printer]);
    assert.deepEqual((await tickets(southTickets)).records.map(row=>row.id),[otherCampusTicket]);
    assert.deepEqual((await tickets(officeTickets)).records.map(row=>row.id),[officeTicket]);
    assert.deepEqual((await tickets(outsideSchool)).records.map(row=>row.id),[remoteTicket]);
    for(const id of [otherCampusTicket,officeTicket,remoteTicket])await deny(ticket(id,1),'40001');
    assert.equal((await tickets()).records[0].revision,1);
    assert.equal((await tickets()).records[0].ticket.assigneeName,'Maya Rao');
    assert.equal((await tickets()).counts.openTickets,2);
    assert.equal((await read(northTickets,'requests')).counts.urgentTickets,1);
    assert.deepEqual((await tickets(northTickets,'startup')).records.map(row=>row.id),[projector,printer]);
    assert.deepEqual((await tickets(northTickets,'printer')).records.map(row=>row.id),[printer]);
    assert.equal((await tickets(northTickets,'printer')).counts.openTickets,2);

    await deny(save(projector,1,{tool:'tickets',status:'resolved'},northTickets));
    await ticket(projector,1,northTickets,{status:'in_progress',assignee:'reviewer'});
    assert.equal((await tickets()).counts.urgentTickets,1);
    await deny(ticket(projector,1,northTickets,{priority:'normal'}),'40001');
    await deny(ticket(projector,2,northTickets,{status:'resolved',resolution:'    '}),'22023');
    const finalTicket={status:'resolved',resolution:'Replaced the power cable.',assignee:'reviewer'};
    await ticket(projector,2,northTickets,finalTicket);
    await ticket(projector,2,northTickets,finalTicket);
    const resolvedQueue=await tickets();
    assert.equal(resolvedQueue.counts.openTickets,1);
    assert.equal(resolvedQueue.counts.urgentTickets,0);
    assert.deepEqual(resolvedQueue.records.map(row=>row.id),[printer,projector]);
    assert.equal(resolvedQueue.records[1].revision,3);
    assert.equal(resolvedQueue.records[1].ticket.resolution,finalTicket.resolution);
    await deny(db.query('select * from public.academyos_custom_department_ticket_assignees($1,$2,$3)',[school,'activities','north']));
    await db.exec('reset role; set role authenticated');
    await deny(tickets());
    await deny(ticket(printer,1));
    const changedAssignment=structuredClone(ticketConfig);
    changedAssignment.campuses[0].staffIds=changedAssignment.campuses[0].staffIds.filter(id=>id!=='reviewer');
    await setConfig(changedAssignment,28);
    assert.equal((await tickets({revision:28})).records.find(row=>row.id===projector).ticket.assigneeName,null);
    await deny(ticket(printer,1,{revision:28},{assignee:'reviewer'}),'22023');
    await deny(tickets({revision:28,member:'reviewer',actor:reviewer}));
    const disabledTickets=structuredClone(ticketConfig);
    delete disabledTickets.departments[0].customTools.tickets;
    await setConfig(disabledTickets,29);
    await deny(tickets({revision:29}));
    await deny(ticket(printer,1,{revision:29}));
    await setConfig(ticketConfig,30);
    assert.equal((await tickets({revision:30})).records.find(row=>row.id===projector).ticket.resolution,finalTicket.resolution);
    const ticketsOnly=structuredClone(ticketConfig);
    ticketsOnly.departments[0].customTools={tickets:'Ticketing'};
    await setConfig(ticketsOnly,31);
    assert.equal((await read({revision:31})).tool,'tickets');
    console.log('Ticketing priority, assignment, resolution, campus isolation, and data preservation passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203050000_custom_department_compliance.sql','utf8'));
    const complianceConfig=structuredClone(ticketConfig);
    for(const department of complianceConfig.departments)department.customTools.compliance='Compliance Tracker';
    const otherComplianceConfig=structuredClone(remoteTicketConfig);
    otherComplianceConfig.departments[0].customTools.compliance='Compliance Tracker';
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,otherComplianceConfig]);
    await setConfig(complianceConfig,32);
    const northCompliance={revision:32};
    const southCompliance={...northCompliance,member:'south',campus:'south'};
    const officeCompliance={...northCompliance,member:'otherDept'};
    const remoteCompliance={workspace:other,revision:1};
    const list=(opts=northCompliance,query='')=>read(opts,'compliance',query);
    const schoolDate=(await list()).today;
    const {rows:[dates]}=await db.query(
      'select ($1::date-1)::text as past,($1::date+1)::text as tomorrow,($1::date+30)::text as soon,($1::date+31)::text as later,($1::date+365)::text as renewed',[schoolDate]);
    const persist=(id,revision,kind,dueOn,options=northCompliance,fields={})=>rpc('save_custom_department_compliance',
      [id,revision,kind,fields.title??'Equipment certificate',fields.reference??'C-01',fields.notes??'',dueOn,null,null,null],options);
    const activity=(id,revision,kind,dueOn,eventId,result=null,options=northCompliance,on=schoolDate,notes='Reviewed on site.')=>
      rpc('save_custom_department_compliance',[id,revision,kind,null,null,notes,dueOn,eventId,on,result],options);
    const log=(id,options=northCompliance,page=0)=>rpc('read_custom_department_compliance_history',[id,page],options);
    const [cert,inspection,oneOff,southItem,officeItem,remoteItem,invalidItem]=[uuid(800),uuid(801),uuid(802),uuid(803),uuid(804),uuid(805),uuid(806)];
    const [renewal,failedInspection,followUp,passedInspection]=[uuid(810),uuid(811),uuid(812),uuid(813)];
    await deny(persist(invalidItem,0,'expiry',null),'22023');
    await deny(persist(invalidItem,0,'inspection',null),'22023');
    await deny(persist(invalidItem,0,'expiry',schoolDate,{...ownerOnly,revision:32}));
    await deny(persist(invalidItem,0,'expiry',schoolDate,{...northCompliance,campus:'south'}));
    await deny(list({...northCompliance,campus:'south'}));
    await persist(cert,0,'expiry',dates.past);
    await persist(cert,0,'expiry',dates.past);
    await persist(inspection,0,'inspection',schoolDate,northCompliance,{title:'Fire exit inspection'});
    await persist(oneOff,0,'inspection',dates.soon,northCompliance,{title:'One-off inspection'});
    await persist(southItem,0,'expiry',dates.past,southCompliance);
    await persist(officeItem,0,'expiry',dates.past,officeCompliance);
    await persist(remoteItem,0,'expiry',dates.past,remoteCompliance);
    for(const id of [southItem,officeItem,remoteItem]){
      await deny(log(id));
      await deny(persist(id,1,'expiry',schoolDate),'40001');
    }
    assert.deepEqual((await list()).records.map(row=>row.id),[cert,inspection,oneOff]);
    assert.deepEqual((await list(southCompliance)).records.map(row=>row.id),[southItem]);
    assert.equal((await list()).records[0].revision,1);
    assert.equal((await list()).counts.complianceOverdue,1);
    assert.equal((await list()).counts.complianceDueSoon,2);
    assert.equal((await read(northCompliance,'tickets')).counts.complianceDueSoon,2);
    assert.equal((await list(northCompliance,'no results')).counts.complianceOverdue,1);
    assert.deepEqual((await list({member:'noCampus',campus:null,revision:32})).records,[]);
    assert.equal((await list()).records[0].compliance.timing,'overdue');
    assert.equal((await list()).records[2].compliance.timing,'due_soon');
    assert.deepEqual((await log(cert)).events,[]);
    await deny(activity(cert,1,'expiry',schoolDate,renewal,null,northCompliance,dates.tomorrow),'22023');
    await deny(activity(cert,1,'expiry',schoolDate,renewal),'22023');
    await activity(cert,1,'expiry',dates.renewed,renewal);
    await activity(cert,1,'expiry',dates.renewed,renewal);
    await deny(activity(cert,1,'expiry',dates.renewed,uuid(814)),'40001');
    assert.equal((await log(cert)).events.length,1);
    assert.equal((await log(cert)).events[0].previousDueOn,dates.past);
    assert.equal((await log(cert)).events[0].nextDueOn,dates.renewed);
    assert.equal((await log(cert)).events[0].recordedBy,'Aarav Shah');
    await deny(persist(cert,2,'expiry',dates.later),'22023');
    await persist(cert,2,'expiry',dates.renewed,northCompliance,{title:'Updated equipment certificate'});
    await deny(activity(inspection,1,'inspection',null,failedInspection,'failed'),'22023');
    await activity(inspection,1,'inspection',schoolDate,failedInspection,'failed');
    await activity(inspection,2,'inspection',dates.tomorrow,followUp,'needs_follow_up');
    await deny(activity(inspection,3,'inspection',null,uuid(815),'passed',northCompliance,dates.past),'22023');
    assert.deepEqual((await log(inspection)).events.map(event=>event.result),['needs_follow_up','failed']);
    await activity(oneOff,1,'inspection',null,passedInspection,'passed');
    const currentCompliance=await list();
    assert.equal(currentCompliance.counts.complianceOverdue,0);
    assert.equal(currentCompliance.counts.complianceDueSoon,1);
    assert.equal(currentCompliance.records.find(row=>row.id===cert).compliance.timing,'scheduled');
    assert.equal(currentCompliance.records.find(row=>row.id===oneOff).compliance.timing,'completed');
    assert.equal(currentCompliance.records.find(row=>row.id===oneOff).dueOn,null);
    await deny(save(cert,1,{tool:'compliance'},northCompliance));
    await deny(db.query('select * from public.academyos_custom_department_compliance_events'));
    await db.exec('reset role; set role authenticated');
    await deny(list());await deny(log(cert));await deny(persist(cert,3,'expiry',dates.renewed));
    const complianceDisabled=structuredClone(complianceConfig);
    delete complianceDisabled.departments[0].customTools.compliance;
    await setConfig(complianceDisabled,33);
    await deny(list({revision:33}));
    await deny(log(cert,{revision:33}));
    const complianceOnly=structuredClone(complianceConfig);
    complianceOnly.departments[0].customTools={compliance:'Compliance Tracker'};
    await setConfig(complianceOnly,34);
    assert.equal((await read({revision:34})).tool,'compliance');
    assert.equal((await log(cert,{revision:34})).events.length,1);
    console.log('Compliance expiry thresholds, inspections, renewal history, retries and campus boundaries passed.');

    await db.exec('reset role');
    const certificates=readFileSync('supabase/migrations/20261126012000_school_certificates.sql','utf8');
    const campusFunction=certificates.indexOf('create function public.academyos_certificate_campus(');
    assert.ok(campusFunction>=0);
    await db.exec(certificates.slice(campusFunction,certificates.indexOf('$$;',campusFunction)+3));
    await db.exec(readFileSync('supabase/migrations/20261203060000_custom_department_roster.sql','utf8'));
    const rosterConfig=structuredClone(complianceConfig);
    for(const department of rosterConfig.departments)department.customTools.roster='Roster and Groups';
    rosterConfig.students=[
      {id:'nina',name:'Nina Shah',admissionNo:'N-100',guardianPhone:'hidden'},
      {id:'jay',name:'Jay Rao',admissionNo:'N-200'},
      {id:'asha',name:'Asha Rao',admissionNo:'S-100'},
      {id:'unassigned',name:'Unassigned pupil',admissionNo:'U-100'},
      {id:'unclear',name:'Ambiguous pupil',admissionNo:'U-200'},
      ...Array.from({length:24},(_,i)=>({id:'north-'+i,name:'Test student '+i,admissionNo:'N-3'+i})),
    ];
    rosterConfig.campuses[0].studentIds=['nina','unclear',...rosterConfig.students.slice(5).map(student=>student.id)];
    rosterConfig.campuses[1].studentIds=['asha','unclear','jay'];
    rosterConfig.classes=[{id:'class-a',campusId:'north',studentIds:['jay']}];

    const rosterAtOtherSchool=structuredClone(otherComplianceConfig);
    rosterAtOtherSchool.departments[0].customTools.roster='Roster and Groups';
    await db.query('update public.academyos_workspaces set configuration=$2 where id=$1',[other,rosterAtOtherSchool]);
    await setConfig(rosterConfig,35);
    const northRoster={revision:35};
    const southRoster={...southCompliance,revision:35};
    const officeRoster={...officeCompliance,revision:35};
    const remoteRoster={workspace:other,revision:1};
    const groups=(options=northRoster,query='')=>read(options,'roster',query);
    const group=(id,view='members',options=northRoster,query='',page=0)=>rpc('read_custom_department_group',[id,view,query,page],options);
    const createGroup=(id,name,options=northRoster)=>rpc('change_custom_department_group',[
      id,'create_group',null,name,'Weekly activities',null,
    ],options);
    const changeStudent=(id,studentId,revision,action='add_group_student',options=northRoster)=>rpc('change_custom_department_group',[
      id,action,revision,null,null,studentId,
    ],options);
    const [robotics,drama,southGroup,officeGroup,remoteGroup,duplicate]=Array.from({length:6},(_,i)=>uuid(900+i));

    await deny(createGroup(robotics,'Robotics',{...ownerOnly,revision:35}));
    await deny(groups({...northRoster,campus:'south'}));
    await deny(createGroup(robotics,'Robotics',{...northRoster,campus:'south'}));
    await deny(createGroup(robotics,'    '),'22023');
    await createGroup(robotics,'Robotics');
    await createGroup(robotics,'Robotics');
    await deny(createGroup(duplicate,'robotics'),'23505');
    await createGroup(drama,'Drama');
    await createGroup(southGroup,'Robotics',southRoster);
    await createGroup(officeGroup,'Robotics',officeRoster);
    await createGroup(remoteGroup,'Robotics',remoteRoster);
    for(const id of [southGroup,officeGroup,remoteGroup,cert]){
      await deny(group(id));
      await deny(changeStudent(id,'nina',1));
    }
    assert.deepEqual((await groups()).records.map(row=>row.title),['Drama','Robotics']);
    assert.equal((await groups(northRoster,'robot')).records[0].id,robotics);
    assert.equal((await groups(northRoster,'missing')).counts.groups,2);
    assert.deepEqual((await groups(southRoster)).records.map(row=>row.id),[southGroup]);
    assert.deepEqual((await groups({member:'noCampus',campus:null,revision:35})).records,[]);

    assert.deepEqual((await group(robotics)).students,[]);
    const available=await group(robotics,'available');
    assert.equal(available.students.length,24);
    assert.ok(available.hasMore);
    assert.equal((await group(robotics,'available',northRoster,'',1)).students.length,2);
    assert.deepEqual((await group(robotics,'available',northRoster,'N-100')).students,[
      {id:'nina',name:'Nina Shah',reference:'N-100'},
    ]);
    assert.deepEqual((await group(robotics,'available',northRoster,'asha')).students,[]);
    for(const studentId of ['asha','unclear','unassigned','made-up']){
      await deny(changeStudent(robotics,studentId,1),'22023');
    }
    await changeStudent(robotics,'nina',1);
    await changeStudent(robotics,'nina',1);
    await deny(changeStudent(robotics,'jay',1),'40001');
    await changeStudent(robotics,'jay',2);
    assert.deepEqual((await group(robotics)).students.map(student=>student.id),['jay','nina']);
    assert.equal((await group(robotics,'available',northRoster,'N-100')).students.length,0);
    await changeStudent(drama,'nina',1);
    const rosterSnapshot=await groups();
    assert.equal(rosterSnapshot.records.find(row=>row.id===robotics).roster.members,2);
    assert.equal(rosterSnapshot.records.find(row=>row.id===drama).roster.members,1);
    assert.equal(rosterSnapshot.counts.rosterMembers,2);
    assert.equal((await read(northRoster,'compliance')).counts.groups,2);
    assert.equal((await groups(southRoster)).counts.rosterMembers,0);
    await deny(changeStudent(robotics,'nina',2,'remove_group_student'),'40001');
    await changeStudent(robotics,'nina',3,'remove_group_student');
    await changeStudent(robotics,'nina',3,'remove_group_student');
    await deny(changeStudent(robotics,'nina',1),'40001');
    assert.equal((await groups()).counts.rosterMembers,2);
    assert.equal((await group(robotics)).revision,4);
    assert.deepEqual((await group(robotics)).students.map(student=>student.id),['jay']);
    await deny(db.query('select * from public.academyos_custom_department_group_members'));
    await db.exec('reset role; set role authenticated');
    await deny(groups());await deny(group(robotics));await deny(createGroup(duplicate,'School band'));

    const moved=structuredClone(rosterConfig);
    moved.classes[0].campusId='south';
    await setConfig(moved,36);
    assert.deepEqual((await group(robotics,'members',{revision:36})).students,[]);
    assert.equal((await groups({revision:36})).counts.rosterMembers,1);
    const rosterDisabled=structuredClone(moved);
    delete rosterDisabled.departments[0].customTools.roster;
    await setConfig(rosterDisabled,37);
    await deny(groups({revision:37}));await deny(group(robotics,'members',{revision:37}));
    await deny(changeStudent(robotics,'nina',4,'add_group_student',{revision:37}));
    const rosterOnly=structuredClone(moved);
    rosterOnly.departments[0].customTools={roster:'Roster and Groups'};
    await setConfig(rosterOnly,38);
    assert.equal((await read({revision:38})).tool,'roster');
    assert.deepEqual((await group(drama,'members',{revision:38})).students.map(student=>student.id),['nina']);
    console.log('Roster opt-in, unique counts, scoped student search, enrollment changes and membership retries passed.');

  }finally{await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
