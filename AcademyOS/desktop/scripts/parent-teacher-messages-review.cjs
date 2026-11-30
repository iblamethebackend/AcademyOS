const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const pgliteModule = process.env.PGLITE_MODULE || '@electric-sql/pglite';
const { PGlite } = require(pgliteModule);
const { btree_gist } = require(join(dirname(require.resolve(pgliteModule)), 'contrib', 'btree_gist.cjs'));

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [school, otherSchool, teacher, subject, owner, parent, otherParent, student] = Array.from({ length: 8 }, (_, i) => uuid(i + 1));
const [link, secondGuardian, sibling, studentLink, pending, foreign] = Array.from({ length: 6 }, (_, i) => uuid(i + 21));
const parentEmail = 'parent@example.test';
const otherEmail = 'other@example.test';
const config = {
  brand: { parentPortal: true },
  members: [
    { id: 'teacher', email: 'teacher@example.test', name: 'Priya Singh', role: 'Teacher', status: 'Active' },
    { id: 'subject', email: 'subject@example.test', name: 'Riya Shah', role: 'Teacher', status: 'Active' },
  ],
  classes: [
    { id: '6a', grade: 'Class 6', section: 'A', classTeacherId: 'teacher', studentIds: ['nina'] },
    { id: '7a', grade: 'Class 7', section: 'A', classTeacherId: 'subject', studentIds: ['kai'] },
  ],
  students: [{ id: 'nina', name: 'Nina Patel' }, { id: 'kai', name: 'Kai Patel' }],
};

function definition(file,name) {
  const sql = readFileSync('supabase/migrations/'+file,'utf8');
  const start = sql.indexOf('create function public.'+name+'(');
  assert.ok(start>=0,name);
  return sql.slice(start,sql.indexOf('$$;',start)+3);
}

async function review() {
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);
      create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);
      create table public.academyos_family_links(
        id uuid primary key,workspace_id uuid,student_id text,user_id uuid,email text,role text,accepted_at timestamptz,revoked_at timestamptz
      );
    `);
    for (const name of ['academyos_approval_member','academyos_approval_campuses']) {
      await db.exec(definition('20261126021900_shared_approvals.sql',name));
    }
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    for (const migration of ['20261203120000_shared_school_calendar','20261203130000_exam_datesheets',
      '20261203140000_parent_teacher_meetings','20261203150000_parent_teacher_messages']) {
      await db.exec(readFileSync('supabase/migrations/'+migration+'.sql','utf8'));
    }
    await db.query('insert into public.academyos_workspaces values ($1,$3,1,$4),($2,$3,1,$4)', [school,otherSchool,owner,config]);
    await db.query(`insert into public.academyos_invitations values
      ($1,'teacher',$2,'teacher@example.test','accepted'),($1,'subject',$3,'subject@example.test','accepted')`, [school,teacher,subject]);
    await db.query(`insert into public.academyos_family_links values
      ($1,$7,'nina',$9,$11,'guardian',now(),null),($2,$7,'nina',$10,$12,'guardian',now(),null),
      ($3,$7,'kai',$9,$11,'guardian',now(),null),($4,$7,'nina',$13,'student@example.test','student',now(),null),
      ($5,$7,'nina',null,'pending@example.test','guardian',null,null),($6,$8,'nina',$9,$11,'guardian',now(),null)`,
      [link,secondGuardian,sibling,studentLink,pending,foreign,school,otherSchool,parent,otherParent,parentEmail,otherEmail,student]);
    await db.query("insert into auth.users values ($1,$3,now()),($2,$4,now())", [parent,otherParent,parentEmail,otherEmail]);
    await db.exec('set role service_role');

    const teacherScope = [school,1,teacher,'teacher',null,null];
    const subjectScope = [school,1,subject,'subject',null,null];
    const parentScope = [null,1,parent,null,link,parentEmail];
    const otherParentScope = [null,1,otherParent,null,secondGuardian,otherEmail];
    const siblingScope = [null,1,parent,null,sibling,parentEmail];
    const pendingScope = [null,1,parent,null,pending,'pending@example.test'];
    const studentScope = [null,1,student,null,studentLink,'student@example.test'];
    const malformedEmail = [null,1,parent,null,link,'different@example.test'];
    const rpc = async (name, args) => {
      const placeholders = args.map((_, i) => '$'+(i+1)).join(',');
      const { rows } = await db.query('select public.academyos_'+name+'('+placeholders+') as result',args);
      return rows[0].result;
    };
    const inbox = (scope, filters = {}) => rpc('read_parent_teacher_inbox',[
      ...scope, filters.classId ?? null, filters.page ?? 0, filters.search ?? '', filters.summary ?? false,
    ]);
    const thread = (scope, dest = link, classId = '6a', before = null) =>
      rpc('read_parent_teacher_thread',[...scope,classId,dest,before]);
    const send = (scope, id, message, dest = link, classId = '6a') =>
      rpc('change_parent_teacher_thread',[...scope,classId,dest,'send',uuid(id),message,null]);
    const read = (scope, through, dest = link) =>
      rpc('change_parent_teacher_thread',[...scope,'6a',dest,'read',null,null,through]);
    const deny = (promise,code='42501') => assert.rejects(promise,error=>error.code===code);

    assert.deepEqual((await inbox(teacherScope)).contacts.map(row=>row.linkId), [link,secondGuardian]);
    assert.equal((await inbox(teacherScope,{search:'other@'})).contacts[0].linkId,secondGuardian);
    assert.equal((await inbox(teacherScope,{classId:'7a'})).contacts.length,0);
    assert.equal((await inbox(parentScope)).contacts[0].participant,'Priya Singh');
    assert.equal((await inbox(siblingScope)).contacts[0].participant,'Riya Shah');
    assert.equal((await inbox([null,1,parent,null,foreign,parentEmail])).contacts.length,0);
    assert.equal((await thread(parentScope)).messages.length,0);
    await deny(inbox(pendingScope));
    await deny(inbox(studentScope));
    await deny(thread(malformedEmail));
    await deny(thread(subjectScope));
    await deny(thread(siblingScope));
    await deny(thread(otherParentScope));
    await deny(thread(teacherScope,foreign));
    await deny(send(teacherScope,101,'\n  \t'),'22023');
    await deny(send(teacherScope,101,'x'.repeat(2001)),'22023');

    await send(subjectScope,100,'This is Kai’s first class update.',sibling,'7a');
    assert.equal((await inbox(siblingScope)).unread,1);
    assert.equal((await thread(siblingScope,sibling,'7a')).messages[0].text,'This is Kai’s first class update.');
    assert.equal((await inbox(parentScope)).unread,0);

    await send(parentScope,101,' Please call me. ');
    await send(parentScope,101,'Please call me.');
    assert.equal((await inbox(teacherScope,{summary:true})).unread,1);
    assert.deepEqual((await inbox(teacherScope,{summary:true})).contacts,[]);
    assert.equal((await inbox(parentScope)).unread,0);
    assert.equal((await inbox(otherParentScope)).unread,0);
    assert.equal((await inbox(siblingScope)).unread,1);
    assert.equal((await thread(otherParentScope,secondGuardian)).messages.length,0);
    assert.equal((await thread(teacherScope)).messages[0].text,'Please call me.');
    assert.equal((await inbox(teacherScope)).unread,1);
    await send(parentScope,102,'I can speak tomorrow.');
    await read(teacherScope,1);
    assert.equal((await inbox(teacherScope)).unread,1);
    await read(teacherScope,2);
    await read(teacherScope,1);
    assert.equal((await inbox(teacherScope)).unread,0);
    await deny(send(parentScope,101,'Different message'),'40001');
    await send(teacherScope,103,'Thanks, I will call tomorrow.');
    assert.equal((await inbox(parentScope)).unread,1);
    assert.equal((await thread(parentScope)).messages.at(-1).mine,false);
    await read(parentScope,3);
    assert.equal((await inbox(parentScope)).unread,0);
    await send(otherParentScope,101,'Separate conversation.',secondGuardian);
    assert.equal((await inbox(teacherScope)).unread,1);
    assert.equal((await thread(parentScope)).messages.length,3);
    assert.equal((await inbox(teacherScope)).contacts[0].linkId,secondGuardian);

    for (let i=0;i<31;i++) await send(teacherScope,200+i,'Update '+i);
    const latest=await thread(parentScope);
    assert.equal(latest.messages.length,30);
    assert.equal(latest.hasOlder,true);
    assert.equal(latest.latestIncoming,34);
    assert.equal((await thread(teacherScope)).latestIncoming,2);
    const older=await thread(parentScope,link,'6a',latest.messages[0].sequence);
    assert.deepEqual(older.messages.map(message=>message.sequence),[1,2,3,4]);
    assert.equal(older.hasOlder,false);

    await deny(db.query('select * from public.academyos_parent_teacher_messages'));
    await deny(db.query('select * from public.academyos_parent_teacher_threads'));
    for (const role of ['anon','authenticated']) {
      await db.exec('reset role; set role '+role);
      await deny(inbox(parentScope));
      await deny(thread(teacherScope));
      await deny(send(parentScope,550,'No access.'));
    }
    await db.exec('reset role');
    await db.query('update auth.users set email_confirmed_at=null where id=$1',[otherParent]);
    await db.exec('set role service_role');
    await deny(thread(otherParentScope,secondGuardian));
    assert.equal((await inbox(teacherScope)).unread,0);
    await db.exec('reset role');
    await db.query('update auth.users set email_confirmed_at=now() where id=$1',[otherParent]);
    await db.query('update public.academyos_family_links set revoked_at=now() where id=$1',[secondGuardian]);
    await db.exec('set role service_role');
    await deny(thread(otherParentScope,secondGuardian));
    await deny(read(teacherScope,1,secondGuardian));
    assert.equal((await inbox(teacherScope)).unread,0);

    await db.exec('reset role');
    await db.query("update public.academyos_invitations set status='revoked' where workspace_id=$1 and user_id=$2",[school,teacher]);
    await db.exec('set role service_role');
    await deny(inbox(teacherScope));
    assert.equal((await inbox(parentScope)).contacts.length,0);
    await deny(thread(parentScope));
    await deny(send(parentScope,300,'Should not send.'));
    console.log('Private threads, both initiators, unread cursors, retries, history, guardian isolation, and access revocation passed.');
  } finally {
    await db.close();
  }
}

review().catch(error=>{console.error(error);process.exitCode=1;});
