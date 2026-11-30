const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const pgliteModule = process.env.PGLITE_MODULE || '@electric-sql/pglite';
const { PGlite } = require(pgliteModule);
const { btree_gist } = require(join(dirname(require.resolve(pgliteModule)), 'contrib', 'btree_gist.cjs'));

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [school, otherSchool, teacher, otherTeacher, owner, parent, otherParent, student, unverified] =
  Array.from({ length: 9 }, (_, i) => uuid(i + 1));
const [childLink, otherGuardian, siblingLink, studentLink, unverifiedLink, otherSchoolLink, unacceptedLink] =
  Array.from({ length: 7 }, (_, i) => uuid(i + 21));
const parentEmail = 'parent@example.test';
const config = {
  brand: { parentPortal: true },
  members: [
    { id: 'teacher', email: 'teacher@example.test', role: 'Teacher', status: 'Active' },
    { id: 'other', email: 'other-teacher@example.test', role: 'Teacher', status: 'Active' },
  ],
  classes: [
    { id: '6a', classTeacherId: 'teacher', studentIds: ['nina','sam'] },
    { id: '6b', classTeacherId: 'other', studentIds: ['kai'] },
  ],
  students: [{ id: 'nina', name: 'Nina Patel' }, { id: 'kai', name: 'Kai Patel' }, { id: 'sam', name: 'Sam Shah' }],
};

function migration(name) {
  return readFileSync(join(__dirname,'..','supabase','migrations',name+'.sql'),'utf8');
}

function definition(file, name) {
  const sql = migration(file);
  const start = sql.indexOf('create function public.'+name+'(');
  assert.ok(start >= 0, name);
  return sql.slice(start, sql.indexOf('$$;', start)+3);
}

async function check() {
  const db = new PGlite({ extensions: { btree_gist } });
  const deny = (promise,code='42501') => assert.rejects(promise,error=>error.code===code);
  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;' +
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);' +
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);' +
      'create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);' +
      'create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,user_id uuid,' +
      'email text,role text,accepted_at timestamptz,revoked_at timestamptz);'
    );
    await db.exec(definition('20261203120000_shared_school_calendar','academyos_school_calendar_staff_scope'));
    for (const name of ['20261125164059_connected_timetable_attendance','20261125173104_period_substitutions',
      '20261203140000_parent_teacher_meetings','20261203160000_student_leave_requests']) {
      await db.exec(migration(name));
    }
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)',
      [school,otherSchool,owner,config]);
    await db.query("insert into public.academyos_invitations values " +
      "($1,'teacher',$2,'teacher@example.test','accepted'),($1,'other',$3,'other-teacher@example.test','accepted')",
      [school,teacher,otherTeacher]);
    await db.query("insert into auth.users values ($1,$5,now()),($2,$6,now())," +
      "($3,'student@example.test',now()),($4,'unverified@example.test',null)",
      [parent,otherParent,student,unverified,parentEmail,'other@example.test']);
    await db.query("insert into public.academyos_family_links values " +
      "($1,$8,'nina',$10,$14,'guardian',now(),null),($2,$8,'nina',$11,'other@example.test','guardian',now(),null)," +
      "($3,$8,'kai',$10,$14,'guardian',now(),null),($4,$8,'nina',$12,'student@example.test','student',now(),null)," +
      "($5,$8,'nina',$13,'unverified@example.test','guardian',now(),null),($6,$9,'nina',$10,$14,'guardian',now(),null)," +
      "($7,$8,'nina',$10,$14,'guardian',null,null)",
      [childLink,otherGuardian,siblingLink,studentLink,unverifiedLink,otherSchoolLink,unacceptedLink,
        school,otherSchool,parent,otherParent,student,unverified,parentEmail]);

    const period = async (id,date,cls='6a',cover=null,workspace=school) => db.query(
      "insert into public.academyos_timetable_periods(id,workspace_id,class_id,teacher_member_id,subject,school_date," +
      "starts_at,ends_at,cover_teacher_member_id) values ($1,$2,$3,'teacher','English',$4,'09:00','09:40',$5)",
      [uuid(id),workspace,cls,date,cover],
    );
    await period(51,'2026-12-01');
    await period(52,'2026-12-02','6a','other');
    await period(53,'2026-12-03','6b');
    await period(54,'2026-12-04');
    await period(55,'2026-12-01','6a',null,otherSchool);
    await period(56,'2026-12-03');
    await db.exec('set role service_role');

    const rpc = async (name, args) => {
      const placeholders = args.map((_, i) => '$'+(i+1)).join(',');
      const { rows } = await db.query('select public.academyos_'+name+'('+placeholders+') as result',args);
      return rows[0].result;
    };
    const teacherScope = [school,1,teacher,'teacher','6a'];
    const otherScope = [school,1,otherTeacher,'other','6b'];
    const guardianScope = [childLink,parent,parentEmail,1];
    const secondaryScope = [otherGuardian,otherParent,'other@example.test',1];
    const siblingScope = [siblingLink,parent,parentEmail,1];
    const guardianRequests = ([link,actor,email,revision]) =>
      rpc('read_student_leave',[null,revision,actor,null,null,link,email,false,0]);
    const teacherRequests = (scope,reviewed=false) => rpc('read_student_leave',[...scope,null,null,reviewed,0]);
    const submit = (scope,id,start='2026-12-01',end='2026-12-03',reason='Family event') =>
      rpc('submit_student_leave',[...scope,uuid(id),start,end,reason]);
    const review = (scope,id,decision,note=null) => rpc('review_student_leave',[...scope,uuid(id),decision,note]);
    const approved = (id,member='teacher',workspace=school,revision=1) =>
      rpc('attendance_approved_leave',[workspace,revision,uuid(id),1,member]);

    assert.equal((await guardianRequests(guardianScope)).canRequest,true);
    assert.deepEqual((await teacherRequests(teacherScope)).requests,[]);
    await deny(teacherRequests([school,1,otherTeacher,'other','6a']));
    await deny(guardianRequests([unacceptedLink,parent,parentEmail,1]));
    await deny(guardianRequests([childLink,parent,'changed@example.test',1]));
    await deny(submit([studentLink,student,'student@example.test',1],100));
    await deny(submit([unverifiedLink,unverified,'unverified@example.test',1],100));
    await deny(submit(guardianScope,100,'2026-12-03','2026-12-01'),'22023');

    await submit(guardianScope,101);
    await submit(guardianScope,101);
    await deny(submit(secondaryScope,101),'40001');
    await deny(submit(secondaryScope,102,'2026-12-03','2026-12-05'),'23P01');
    await submit(siblingScope,103);
    await submit([otherSchoolLink,parent,parentEmail,1],104);
    assert.deepEqual((await guardianRequests(guardianScope)).requests.map(item=>item.id),[uuid(101)]);
    assert.deepEqual((await guardianRequests(siblingScope)).requests.map(item=>item.id),[uuid(103)]);
    assert.deepEqual((await guardianRequests(secondaryScope)).requests,[]);
    assert.deepEqual((await teacherRequests(teacherScope)).requests.map(item=>item.studentName),['Nina Patel']);
    assert.deepEqual((await teacherRequests(otherScope)).requests.map(item=>item.studentName),['Kai Patel']);
    await deny(review(otherScope,101,'approved'));
    await deny(review(teacherScope,104,'approved'));
    assert.deepEqual(await approved(51),[]);

    await review(teacherScope,101,'declined','Please correct the dates.');
    assert.equal((await guardianRequests(guardianScope)).requests[0].decisionNote,'Please correct the dates.');
    assert.deepEqual(await approved(51),[]);
    await submit(guardianScope,105);
    await review(teacherScope,105,'approved');
    await review(teacherScope,105,'approved');
    await deny(review(teacherScope,105,'declined'),'40001');
    await deny(submit(secondaryScope,106,'2026-12-03','2026-12-03'),'23P01');
    assert.deepEqual((await teacherRequests(teacherScope,true)).requests.map(item=>item.status),['approved','declined']);
    assert.equal((await guardianRequests(guardianScope)).requests[0].status,'approved');
    assert.deepEqual(await approved(51),['nina']);
    assert.deepEqual(await approved(52,'other'),['nina']);
    await deny(approved(52),'40001');
    assert.deepEqual(await approved(56),['nina']);
    assert.deepEqual(await approved(53),[]);
    assert.deepEqual(await approved(54),[]);
    assert.deepEqual(await approved(55,'teacher',otherSchool),[]);
    await deny(approved(55),'40001');

    await deny(db.query('select * from public.academyos_student_leave_requests'));
    await db.exec('set role authenticated');
    await deny(guardianRequests(guardianScope));
    await deny(approved(51));
    await db.exec('reset role');
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[childLink]);
    const transferred = structuredClone(config);
    transferred.classes[0].studentIds = ['sam'];
    transferred.classes[1].studentIds.push('nina');
    await db.query('update public.academyos_workspaces set revision=2,configuration=$2 where id=$1',[school,transferred]);
    await db.exec('set role service_role');
    await deny(guardianRequests([childLink,parent,parentEmail,2]));
    await deny(teacherRequests(teacherScope),'40001');
    assert.deepEqual((await teacherRequests([school,2,teacher,'teacher','6a'],true)).requests,[]);
    await deny(review([school,2,teacher,'teacher','6a'],105,'approved'));
    assert.deepEqual(await approved(51,'teacher',school,2),[]);
    assert.deepEqual(await approved(53,'teacher',school,2),['nina']);
    console.log('Student leave submission, decisions, roster scoping, attendance dates, retries and overlap checks passed.');
  } finally {
    await db.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
