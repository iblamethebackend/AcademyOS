const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {dirname,join}=require('node:path');
const pgliteModule=process.env.PGLITE_MODULE||'@electric-sql/pglite';
const {PGlite}=require(pgliteModule);
const {btree_gist}=require(join(dirname(require.resolve(pgliteModule)),'contrib','btree_gist.cjs'));

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [northSchool,otherSchool,director,teacher,principal,office,owner,otherDirector,parent,student]=
  Array.from({length:10},(_,i)=>uuid(i+1));
const [northLink,southLink,studentLink,pendingLink]=[11,12,13,14].map(uuid);
const [whole,north,south,meeting,localMeeting,foreign,nextMonth,invalid]=[21,22,23,24,25,26,27,28].map(uuid);
const email='parent@example.test';
const state={
  academic:{name:'2026–27',start:'2026-06-01',end:'2027-03-31',
    holidays:[{id:'h1',date:'2026-12-25',name:'Winter holiday'},{id:'h2',date:'2027-01-26',name:'Republic Day'}]},
  members:[
    {id:'director',email:'director@example.test',role:'Director',status:'Active'},
    {id:'teacher',email:'teacher@example.test',role:'Teacher',status:'Active'},
    {id:'principal',email:'principal@example.test',role:'Principal',status:'Active'},
    {id:'office',email:'office@example.test',role:'Front office',status:'Active'},
    {id:'owner',email:'owner@example.test',role:'School Admin',status:'Active'},
  ],
  campuses:[
    {id:'north',name:'North campus',staffIds:['teacher'],studentIds:['nina','kai']},
    {id:'south',name:'South campus',inChargeId:'principal',studentIds:[]},
  ],
  students:[{id:'nina',grade:'6'},{id:'kai',grade:'7'}],
  classes:[{id:'7a',campusId:'south',studentIds:['kai']}],
};

function definition(file,name){
  const sql=readFileSync('supabase/migrations/'+file,'utf8');
  const start=sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}

async function test(){
  const db=new PGlite({extensions:{btree_gist}});
  try{
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);
      create table public.academyos_family_links(
        id uuid primary key,workspace_id uuid,student_id text,user_id uuid,email text,role text,accepted_at timestamptz,revoked_at timestamptz
      );
    `);
    for(const name of ['academyos_approval_member','academyos_approval_campuses'])
      await db.exec(definition('20261126021900_shared_approvals.sql',name));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    await db.exec(readFileSync('supabase/migrations/20261203120000_shared_school_calendar.sql','utf8'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[northSchool,otherSchool,owner,state]);
    for(const [id,member,workspace] of [[director,'director',northSchool],[teacher,'teacher',northSchool],
      [principal,'principal',northSchool],[office,'office',northSchool],[otherDirector,'director',otherSchool]]){
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[workspace,member,id,member+'@example.test']);
    }
    await db.query(`insert into public.academyos_family_links values
      ($1,$5,'nina',$6,$8,'guardian',now(),null),($2,$5,'kai',$6,$8,'guardian',now(),null),
      ($3,$5,'kai',$7,'student@example.test','student',now(),null),
      ($4,$5,'nina',$6,$8,'guardian',null,null)`,[northLink,southLink,studentLink,pendingLink,northSchool,parent,student,email]);
    await db.exec('set role service_role');

    const rpc=(name,params)=>db.query('select public.academyos_'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') as result',params)
      .then(({rows})=>rows[0].result);
    const month='2026-12-01';
    const scope=({workspace=northSchool,revision=1,user=director,member='director'}={})=>[workspace,revision,user,member];
    const staff=(options,manage=false,on=month)=>rpc('read_staff_school_calendar',[...scope(options),manage,on]);
    const family=(link,{user=parent,mail=email,revision=1,on=month}={})=>rpc('read_family_school_calendar',[link,user,mail,revision,on]);
    const save=(id,values={},options,revision=0)=>rpc('change_school_calendar_event',[
      ...scope(options),id,'save',revision,{title:'School assembly',kind:'event',campusId:null,date:'2026-12-04',
        startsAt:null,endsAt:null,location:'',details:'',...values},
    ]);
    const cancel=(id,revision,options)=>rpc('change_school_calendar_event',[...scope(options),id,'cancel',revision,null]);
    const ids=result=>result.events.map(event=>event.id);
    const deny=(promise,code)=>assert.rejects(promise,error=>error.code===code);
    const northStaff={user:teacher,member:'teacher'},southStaff={user:principal,member:'principal'};
    const visitor={user:parent,member:'teacher'},setupOwner={user:owner,member:'owner'};
    const foreignScope={workspace:otherSchool,user:otherDirector};
    const southStudent={user:student,mail:'student@example.test'};

    await deny(save(invalid,{},northStaff),'42501');
    await deny(save(invalid,{campusId:'missing'}),'22023');
    await deny(save(invalid,{startsAt:'12:00',endsAt:'11:00'}),'22023');
    await deny(save(invalid,{startsAt:'12:00'}),'22023');
    await deny(save(invalid,{kind:'secret'}),'22023');
    await deny(staff(visitor),'42501');
    await deny(staff(setupOwner),'42501');
    await deny(staff(northStaff,true),'42501');
    await deny(staff({revision:0},true),'40001');
    await deny(staff({},true,'2026-12-02'),'22023');

    await save(whole);
    await save(whole);
    await deny(save(whole,{title:'Changed replay'}),'40001');
    await save(north,{title:'North open house',campusId:'north',date:'2026-12-05'});
    await save(south,{title:'South open house',campusId:'south',date:'2026-12-06'});
    await save(meeting,{title:'Staff planning',kind:'staff_meeting',date:'2026-12-07',startsAt:'09:00',endsAt:'09:45',location:'Conference room'});
    await save(localMeeting,{title:'South staff briefing',kind:'staff_meeting',campusId:'south',date:'2026-12-09'});
    await save(foreign,{},foreignScope);
    await save(nextMonth,{title:'Sports day',date:'2027-01-03'});
    const directorMonth=await staff({},true);
    assert.deepEqual(ids(directorMonth),[whole,north,south,meeting,localMeeting]);
    assert.deepEqual(directorMonth.academic,{name:'2026–27',start:'2026-06-01',end:'2027-03-31'});
    assert.deepEqual(directorMonth.holidays,[{id:'h1',date:'2026-12-25',name:'Winter holiday'}]);
    assert.deepEqual(directorMonth.campuses.map(campus=>campus.id),['north','south']);
    assert.deepEqual(ids(await staff(northStaff)),[whole,north,meeting]);
    assert.deepEqual(ids(await staff(southStaff)),[whole,south,meeting,localMeeting]);
    assert.deepEqual(ids(await staff({user:office,member:'office'})),[whole,meeting]);
    assert.deepEqual(ids(await staff(foreignScope,true)),[foreign]);
    const january=await staff(northStaff,false,'2027-01-01');
    assert.deepEqual(ids(january),[nextMonth]);
    assert.equal(january.holidays[0].name,'Republic Day');
    assert.deepEqual(ids(await family(northLink)),[whole,north]);
    assert.deepEqual(ids(await family(southLink)),[whole,south]);
    assert.deepEqual(ids(await family(studentLink,southStudent)),[whole,south]);
    assert.deepEqual((await family(southLink)).campuses,[]);
    assert.equal(await family(pendingLink),null);
    assert.equal(await family(studentLink),null);
    assert.equal(await family(northLink,{mail:'invalid@example.test'}),null);
    assert.equal(await family(northLink,{revision:0}),null);
    await deny(cancel(north,1,foreignScope),'42501');
    await deny(cancel(north,1,southStaff),'42501');

    await save(north,{title:'Moved open house',campusId:'south',date:'2026-12-05'},undefined,1);
    await deny(save(north,{},undefined,1),'40001');
    assert.deepEqual(ids(await family(northLink)),[whole]);
    assert.deepEqual(ids(await family(southLink)),[whole,north,south]);
    assert.equal((await family(southLink)).events.find(event=>event.id===north).revision,2);
    await cancel(north,2);
    await cancel(north,2);
    assert.deepEqual(ids(await family(southLink)),[whole,south]);
    await deny(save(north,{},undefined,3),'40001');
    await deny(db.query('select * from public.academyos_school_calendar_events'),'42501');

    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[northLink]);
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and user_id=$2",[northSchool,teacher]);
    await db.exec('set role service_role');
    assert.equal(await family(northLink),null);
    await deny(staff(northStaff),'42501');
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(staff({},true),'42501');
      await deny(family(southLink),'42501');
      await deny(save(invalid),'42501');
    }
    console.log('Academic dates, holiday reuse, staff and family campus scopes, Director edits and cancellations, and database privileges passed.');

    // Apply the exam migration after exercising the original calendar functions.
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203130000_exam_datesheets.sql','utf8'));
    const [examStaff,southExamStaff,classTeacher,wrongSubjectTeacher,otherChildLink,ninaStudentLink,foreignExamStaff]=
      [31,32,33,34,35,36,37].map(uuid);
    const examState={
      ...state,
      campuses:[
        {...state.campuses[0],staffIds:['teacher','exams','wrong-subject']},
        {...state.campuses[1],staffIds:['south-exams']},
      ],
      academic:{...state.academic,subjects:['Mathematics','Science']},
      members:[...state.members,...[
        ['exams','Examinations'],['south-exams','Examinations'],['class-teacher','Teacher'],['wrong-subject','Teacher'],
      ].map(([id,role])=>({id,role,status:'Active',email:id+'@example.test'}))],
      students:[...state.students,{id:'maya',grade:'6'}],
      classes:[
        {id:'6a',grade:'Class 6',section:'A',campusId:'north',studentIds:['nina'],classTeacherId:'class-teacher',
          subjectTeachers:[{memberId:'teacher',subject:'Mathematics'},{memberId:'wrong-subject',subject:'Science'}]},
        {id:'6b',grade:'Class 6',section:'B',campusId:'north',studentIds:['maya'],subjectTeachers:[]},
        {...state.classes[0],grade:'Class 7',section:'A'},
      ],
    };
    await db.query('update public.academyos_workspaces set configuration=$1,revision=2',[examState]);
    await db.query("update public.academyos_invitations set status='accepted' where workspace_id=$1 and user_id=$2",[northSchool,teacher]);
    await db.query('update public.academyos_family_links set revoked_at=null where id=$1',[northLink]);
    for(const [id,member,workspace] of [[examStaff,'exams',northSchool],[southExamStaff,'south-exams',northSchool],
      [classTeacher,'class-teacher',northSchool],[wrongSubjectTeacher,'wrong-subject',northSchool],[foreignExamStaff,'exams',otherSchool]]){
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[workspace,member,id,member+'@example.test']);
    }
    await db.query(`insert into public.academyos_family_links values
      ($1,$3,'maya',$4,$5,'guardian',now(),null),($2,$3,'nina',$6,'student@example.test','student',now(),null)`,
      [otherChildLink,ninaStudentLink,northSchool,parent,email,student]);
    await db.exec('set role service_role');

    const [math,overlap,adjacent,later,elsewhere,southExam]=[41,42,43,44,45,46].map(uuid);
    const examActor={user:examStaff,member:'exams',revision:2};
    const southExamActor={user:southExamStaff,member:'south-exams',revision:2};
    const foreignExamActor={user:foreignExamStaff,member:'exams',workspace:otherSchool,revision:2};
    const mathInput={title:'Midterm examination',campusId:'north',classId:'6a',subject:'Mathematics',
      date:'2026-12-14',startsAt:'09:00',endsAt:'10:00',room:'Room A'};
    const examDatesheet=({actor=examActor,period='upcoming',campus=null,page=0}={})=>
      rpc('read_exam_datesheet',[...scope(actor),'2026-12-01',period,campus,page]);
    const changeExam=(id,action,revision,values=null,actor=examActor)=>
      rpc('change_exam_session',[...scope(actor),id,revision,action,values]);
    const examIds=result=>result.exams.map(exam=>exam.id);
    const calendarStaff=(actor,manage=false)=>staff({...actor,revision:2},manage);
    const calendarFamily=(link,options={})=>family(link,{revision:2,...options});

    assert.deepEqual((await examDatesheet()).campuses.map(campus=>campus.id),['north']);
    assert.deepEqual((await examDatesheet()).classes.map(cls=>cls.id),['6a','6b']);
    assert.equal((await examDatesheet()).through,'2026-12-14');
    await deny(examDatesheet({campus:'south'}),'42501');
    await deny(examDatesheet({actor:{...northStaff,revision:2}}),'42501');
    await deny(changeExam(math,'save',0,mathInput,{revision:2}),'42501');
    await deny(changeExam(math,'save',0,{...mathInput,campusId:'south'}),'42501');
    await deny(changeExam(math,'save',0,{...mathInput,classId:'7a'}),'22023');
    await deny(changeExam(math,'save',0,{...mathInput,subject:'Other'}),'22023');
    await deny(changeExam(math,'save',0,{...mathInput,endsAt:'08:30'}),'22023');
    await changeExam(math,'save',0,mathInput);
    await changeExam(math,'save',0,mathInput);
    await changeExam(later,'save',0,{...mathInput,date:'2026-12-15'});
    await changeExam(southExam,'save',0,{...mathInput,campusId:'south',classId:'7a'},southExamActor);
    await changeExam(elsewhere,'save',0,mathInput,foreignExamActor);
    assert.deepEqual(examIds(await examDatesheet()),[math]);
    assert.deepEqual(examIds(await examDatesheet({period:'all'})),[math,later]);
    assert.deepEqual(examIds(await calendarStaff(northStaff)),[]);
    assert.deepEqual(examIds(await calendarFamily(northLink)),[]);
    await deny(changeExam(math,'publish',1,null,southExamActor),'42501');
    await deny(changeExam(math,'publish',1,null,foreignExamActor),'42501');
    await changeExam(math,'publish',1);
    await changeExam(math,'publish',1);
    await changeExam(southExam,'publish',1,null,southExamActor);
    await changeExam(elsewhere,'publish',1,null,foreignExamActor);
    assert.deepEqual(examIds(await calendarStaff(northStaff)),[math]);
    assert.deepEqual(examIds(await calendarStaff({user:classTeacher,member:'class-teacher'})),[math]);
    assert.deepEqual(examIds(await calendarStaff({user:wrongSubjectTeacher,member:'wrong-subject'})),[]);
    assert.deepEqual(examIds(await calendarStaff(southStaff)),[]);
    assert.deepEqual(examIds(await calendarStaff({user:otherDirector,workspace:otherSchool},true)),[elsewhere]);
    assert.deepEqual(examIds(await calendarStaff({},true)),[math,southExam]);
    assert.deepEqual(examIds(await calendarFamily(northLink)),[math]);
    assert.deepEqual(examIds(await calendarFamily(ninaStudentLink,southStudent)),[math]);
    assert.deepEqual(examIds(await calendarFamily(otherChildLink)),[]);
    assert.deepEqual(examIds(await calendarFamily(southLink)),[southExam]);
    assert.equal((await calendarFamily(northLink)).exams[0].className,'Class 6 A');
    assert.equal((await calendarFamily(northLink)).exams[0].subject,'Mathematics');
    assert.ok(ids(await calendarFamily(northLink)).includes(whole));
    assert.ok(!(await calendarFamily(northLink)).events.some(event=>event.kind==='staff_meeting'));

    await changeExam(overlap,'save',0,{...mathInput,startsAt:'09:30',endsAt:'10:30'});
    await deny(changeExam(overlap,'publish',1),'23P01');
    assert.equal((await examDatesheet()).exams.find(exam=>exam.id===overlap).status,'draft');
    await changeExam(adjacent,'save',0,{...mathInput,startsAt:'10:00',endsAt:'11:00'});
    await changeExam(adjacent,'publish',1);
    await deny(changeExam(adjacent,'save',2,{...mathInput,startsAt:'09:40',endsAt:'10:15'}),'23P01');
    await changeExam(adjacent,'save',2,{...mathInput,startsAt:'11:00',endsAt:'12:00',room:'Room B'});
    await deny(changeExam(adjacent,'cancel',2),'40001');
    assert.deepEqual(examIds(await calendarStaff(northStaff)),[math,adjacent]);
    assert.equal((await calendarFamily(northLink)).exams.at(-1).room,'Room B');
    await changeExam(adjacent,'cancel',3);
    await changeExam(adjacent,'cancel',3);
    assert.deepEqual(examIds(await calendarFamily(northLink)),[math]);
    assert.equal((await examDatesheet({period:'all'})).exams.find(exam=>exam.id===adjacent).status,'cancelled');

    await db.exec('reset role');
    const changed={...examState,classes:examState.classes.map(cls=>cls.id==='6a'?{...cls,subjectTeachers:[]}:cls)};
    await db.query('update public.academyos_workspaces set configuration=$2,revision=3 where id=$1',[northSchool,changed]);
    await db.exec('set role service_role');
    assert.deepEqual(examIds(await staff({...northStaff,revision:3})),[]);
    assert.deepEqual(examIds(await family(northLink,{revision:3})),[math]);
    await deny(db.query('select * from public.academyos_exam_sessions'),'42501');
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(examDatesheet(),'42501');
      await deny(changeExam(later,'publish',1),'42501');
    }
    console.log('Exam datesheets, 14-day boundaries, assignment scopes, published calendar visibility and conflict checks passed.');

    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/20261203140000_parent_teacher_meetings.sql','utf8'));
    const [alternateParent,alternateLink,northSlot,southSlot,overlappingSlot,nextSlot,earlySlot]=[51,52,53,54,55,56,57].map(uuid);
    const alternateEmail='another-parent@example.test';
    const meetingState={
      ...changed,school:{timezone:'Asia/Kolkata'},
      members:changed.members.map(member=>member.id==='class-teacher'?{...member,name:'Priya Singh'}:member),
      students:changed.students.map(child=>child.id==='nina'?{...child,name:'Nina Shah'}:child),
      classes:changed.classes.map(cls=>cls.id==='7a'?{...cls,classTeacherId:'teacher'}:cls),
    };
    await db.query('update public.academyos_workspaces set configuration=$2,revision=4 where id=$1',[northSchool,meetingState]);
    await db.query(`insert into public.academyos_family_links values($1,$2,'nina',$3,$4,'guardian',now(),null)`,
      [alternateLink,northSchool,alternateParent,alternateEmail]);
    await db.exec('set role service_role');

    const trainer={user:classTeacher,member:'class-teacher',revision:4};
    const southTrainer={...northStaff,revision:4};
    const wrongTrainer={user:wrongSubjectTeacher,member:'wrong-subject',revision:4};
    const alt={link:alternateLink,actor:alternateParent,mail:alternateEmail};
    const northParent={link:northLink,actor:parent,mail:email};
    const southParent={...northParent,link:southLink};
    const otherChild={...northParent,link:otherChildLink};
    const studentIdentity={link:ninaStudentLink,actor:student,mail:'student@example.test'};
    const slotDate='2099-06-07',slotMonth='2099-06-01';
    const openValues={classId:'6a',date:slotDate,startsAt:'09:00',endsAt:'09:20',location:'Room 4'};

    const listTeacher=(actor=trainer,page=0)=>rpc('read_teacher_ptm_slots',[...scope(actor),page]);
    const listFamily=({link,actor,mail}=northParent,page=0)=>rpc('read_family_ptm_slots',[link,actor,mail,4,page]);
    const teacherChange=(id,action,rev,form=null,actor=trainer)=>
      rpc('change_teacher_ptm_slot',[...scope(actor),id,rev,action,form]);
    const parentChange=(id,action,rev,{link,actor,mail}=northParent)=>
      rpc('change_family_ptm_booking',[link,actor,mail,4,id,rev,action]);
    const teacherCalendar=(actor=trainer,manage=false)=>staff(actor,manage,slotMonth);
    const familyCalendar=({link,actor,mail}=northParent)=>family(link,{user:actor,mail,revision:4,on:slotMonth});
    const meetingIds=result=>result.meetings.map(meeting=>meeting.id);
    const slotIds=result=>result.slots.map(slot=>slot.id);

    await deny(teacherChange(northSlot,'open',0,openValues,wrongTrainer),'42501');
    await deny(teacherChange(northSlot,'open',0,openValues,{revision:4}),'42501');
    await deny(teacherChange(earlySlot,'open',0,{...openValues,date:'2000-01-01'}),'22023');
    assert.deepEqual((await listTeacher()).classes,[{id:'6a',name:'Class 6 A'}]);
    assert.deepEqual((await listTeacher(wrongTrainer)).classes,[]);
    await teacherChange(northSlot,'open',0,openValues);
    await teacherChange(northSlot,'open',0,openValues);
    await deny(teacherChange(overlappingSlot,'open',0,{...openValues,startsAt:'09:10',endsAt:'09:30'}),'23P01');
    await teacherChange(nextSlot,'open',0,{...openValues,startsAt:'09:20',endsAt:'09:40'});
    await teacherChange(southSlot,'open',0,{...openValues,classId:'7a'},southTrainer);
    assert.deepEqual(slotIds(await listFamily()),[northSlot,nextSlot]);
    assert.deepEqual(slotIds(await listFamily(southParent)),[southSlot]);
    assert.deepEqual(slotIds(await listFamily(otherChild)),[]);
    await deny(listFamily(studentIdentity),'42501');
    await deny(listFamily({...northParent,link:pendingLink}),'42501');
    await deny(parentChange(northSlot,'book',1,southParent),'42501');
    assert.deepEqual(meetingIds(await familyCalendar()),[]);
    assert.deepEqual(meetingIds(await teacherCalendar()),[]);

    await parentChange(northSlot,'book',1);
    await parentChange(northSlot,'book',1);
    await deny(parentChange(northSlot,'book',1,alt),'40001');
    await deny(parentChange(southSlot,'book',1,southParent),'23P01');
    await deny(parentChange(northSlot,'cancel',2,alt),'42501');
    await deny(teacherChange(northSlot,'close',2,null,southTrainer),'42501');
    const bookedSlot=(await listFamily()).slots[0];
    assert.equal(bookedSlot.booked,true);
    assert.equal(bookedSlot.teacherName,'Priya Singh');
    assert.equal(Object.hasOwn(bookedSlot,'student_id'),false);
    assert.deepEqual(slotIds(await listFamily(alt)),[nextSlot]);
    assert.equal((await listTeacher()).slots[0].studentName,'Nina Shah');
    assert.deepEqual(meetingIds(await familyCalendar()),[northSlot]);
    assert.deepEqual(meetingIds(await familyCalendar(alt)),[]);
    assert.deepEqual(meetingIds(await familyCalendar(studentIdentity)),[]);
    assert.deepEqual(meetingIds(await familyCalendar(southParent)),[]);
    assert.deepEqual(meetingIds(await teacherCalendar(wrongTrainer)),[]);
    assert.deepEqual(meetingIds(await teacherCalendar({revision:4},true)),[]);
    assert.equal((await teacherCalendar()).meetings[0].participant,'Nina Shah');

    await deny(parentChange(northSlot,'cancel',1),'40001');
    await parentChange(northSlot,'cancel',2);
    assert.deepEqual(meetingIds(await familyCalendar()),[]);
    assert.deepEqual(meetingIds(await teacherCalendar()),[]);
    assert.equal((await listFamily()).slots[0].booked,false);
    await parentChange(northSlot,'book',3,alt);
    assert.deepEqual(meetingIds(await familyCalendar(alt)),[northSlot]);
    assert.deepEqual(meetingIds(await familyCalendar()),[]);
    await parentChange(southSlot,'book',1,southParent);
    assert.deepEqual(meetingIds(await teacherCalendar(southTrainer)),[southSlot]);
    await teacherChange(northSlot,'close',4);
    assert.deepEqual(meetingIds(await familyCalendar(alt)),[]);
    await deny(parentChange(northSlot,'book',4),'42501');

    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[southLink]);
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and member_id='class-teacher'",[northSchool]);
    await db.exec('set role service_role');
    await deny(listFamily(southParent),'42501');
    assert.equal(await familyCalendar(southParent),null);
    await deny(listTeacher(),'42501');
    assert.deepEqual(slotIds(await listFamily()),[]);
    await deny(db.query('select * from public.academyos_ptm_slots'),'42501');
    for(const role of ['anon','authenticated']){
      await db.exec('reset role; set role '+role);
      await deny(listTeacher(),'42501');
      await deny(listFamily(),'42501');
      await deny(parentChange(nextSlot,'book',1),'42501');
    }
    console.log('PTM class scope, slot overlap protection, booking and cancellation, private calendars, and revoked access passed.');


  } finally {await db.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
