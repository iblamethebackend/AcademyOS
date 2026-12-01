const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const uuid = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,otherSchool,owner,staff,guardian,student,unverified,anotherGuardian,legacyUser,
  enrolled,pending,otherChild,lowerGrade,foreignChild,guardianInvite,studentInvite,otherLink,legacyInvite,cancelInvite,staffInvite,cancelledCode] =
  Array.from({length:21},(_,index)=>uuid(index+1));
const guardians = {primary:'guardian@example.test',other:'other@example.test'};
const studentEmail = 'student@example.test';
const configuration = {
  students:[{id:enrolled,grade:'Class 6'},{id:otherChild,grade:'Class 7'},{id:lowerGrade,grade:'Class 4'},{id:foreignChild,grade:'Class 6'}],
  brand:{parentPortal:true,studentPortal:true,studentPortalMinGrade:6},
  members:[{id:'staff',status:'Invited',email:'staff@example.test'}],
};
const hash = letter => letter.repeat(64);
const deny = (result,code,message) => assert.rejects(result,error=>error.code===code&&(!message||message.test(error.message)));

async function run() {
  const db = new PGlite();
  const migration = name => readFileSync(join(__dirname,'..','supabase','migrations',name+'.sql'),'utf8');
  const rpc = async (name,args) => {
    const parameters = args.map((_,index)=>'$'+(index+1)).join(',');
    return (await db.query('select public.academyos_'+name+'('+parameters+') as result',args)).rows[0].result;
  };
  const write = (child,id,action,role=null,email=null,code=null,tenant=school) =>
    rpc('write_admissions_family_invite',[tenant,1,child,staff,id,action,role,email,code]);
  const read = (child,tenant=school) => rpc('read_admissions_family_onboarding',[tenant,1,child]);
  const links = async () => (await read(enrolled)).links.map(({id,status})=>[id,status]);
  const open = (email,id=null) => db.query('select id,kind from public.academyos_open_invites($1,$2)',[email,id]);
  const visible = async id => (await db.query('select id from public.academyos_visible_family_links where id=$1',[id])).rows.length>0;
  const redeem = (actor,code,consent=true) => rpc('redeem_invite',[actor,code,null,false,consent]);
  const accept = (id,actor,email) => rpc('accept_family_link',[id,school,1,actor,email]);
  const consent = (link,actor,email,id=studentInvite) => rpc('record_student_access_consent',[school,1,link,actor,email,id]);
  const consentView = (link,actor,email) => rpc('read_student_access_consent',[school,1,link,actor,email]);

  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls; create schema auth;'+
      'create function auth.uid() returns uuid language sql as $$ select null::uuid $$;'+
      'create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz);'+
      'create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb,school_name text,updated_at timestamptz);'+
      'create table public.academyos_invitations(id uuid primary key,workspace_id uuid,member_id text,email text,role text,status text,expires_at timestamptz,user_id uuid);'+
      'create table public.academyos_attendance_entries(student_id text,period_id uuid);'+
      'grant select,update on public.academyos_workspaces,public.academyos_invitations to service_role;'+
      'grant usage on schema auth to service_role; grant select on auth.users to service_role;',
    );
    await db.exec(migration('20261126004114_connected_admissions'));
    const family = migration('20261126001046_connected_family_portals');
    const familyAccessSql = family.slice(0,family.indexOf('create function public.academyos_family_day('));
    await db.exec(familyAccessSql+
      'revoke all on function public.academyos_add_family_link(uuid,integer,uuid,uuid,text,text,text),'+
      ' public.academyos_accept_family_link(uuid,uuid,integer,uuid,text) from public,anon,authenticated;'+
      'grant execute on function public.academyos_add_family_link(uuid,integer,uuid,uuid,text,text,text),'+
      ' public.academyos_accept_family_link(uuid,uuid,integer,uuid,text) to service_role; commit;');
    await db.exec(migration('20261126120000_verified_account_routing'));
    await db.query("insert into public.academyos_workspaces values($1,$3,1,$4,'Riverdale',now()),($2,$3,1,$4,'Other school',now())",
      [school,otherSchool,owner,configuration]);
    for (const [id,email,confirmed] of [
      [owner,'owner@example.test',true],[staff,'staff@example.test',true],[guardian,guardians.primary,true],
      [student,studentEmail,true],[unverified,studentEmail,false],[anotherGuardian,guardians.other,true],[legacyUser,'legacy@example.test',true],
    ]) await db.query('insert into auth.users values($1,$2,case when $3 then now() end,null)',[id,email,confirmed]);
    for (const [id,tenant,stage,email] of [
      [enrolled,school,'admitted',guardians.primary.toUpperCase()],[pending,school,'applied',guardians.primary],
      [otherChild,school,'admitted',guardians.other],[lowerGrade,school,'admitted',guardians.primary],[foreignChild,otherSchool,'admitted',guardians.other],
    ]) await db.query(
      'insert into public.academyos_admissions(id,workspace_id,student_name,guardian_name,guardian_email,grade,stage,receipt_reference,enrolled_class_id,admission_number)'+
      " values($1,$2,'Applicant','Guardian',$4,'Class 6',$3,case when $3='admitted' then 'Existing receipt' end,"+
      " case when $3='admitted' then '6A' end,case when $3='admitted' then $1::uuid::text end)",[id,tenant,stage,email],
    );
    await db.query("insert into public.academyos_invitations values($1,$2,'staff','staff@example.test','Teacher','pending',now()+interval '1 day',null)",
      [staffInvite,school]);
    await db.exec(migration('20261204050000_admissions_family_onboarding'));
    await db.exec('set role service_role');

    assert.deepEqual((await open('staff@example.test')).rows,[{id:staffInvite,kind:'staff'}]);
    assert.equal((await read(enrolled)).guardianEmail,guardians.primary);
    assert.equal(await read(pending),null);
    assert.equal(await read(foreignChild),null);
    await deny(write(pending,guardianInvite,'create','guardian',guardians.primary,hash('1')),'22023',/Enrol/);
    await deny(write(foreignChild,guardianInvite,'create','guardian',guardians.primary,hash('1')),'22023',/Enrol/);
    await deny(write(enrolled,guardianInvite,'create','guardian',guardians.other,hash('1')),'22023',/guardian email/);
    await deny(write(lowerGrade,studentInvite,'create','student',studentEmail),'22023',/school settings/);
    await deny(write(enrolled,studentInvite,'create','student',guardians.primary),'22023',/separate email/);
    await write(enrolled,guardianInvite,'create','guardian',guardians.primary,hash('1'));
    await write(enrolled,studentInvite,'create','student',studentEmail);
    assert.deepEqual(await links(),[[guardianInvite,'awaiting_acceptance'],[studentInvite,'awaiting_consent']]);
    assert.equal(await rpc('invite_admission',[hash('1'),null]),true);
    assert.equal(await visible(studentInvite),false);
    assert.equal((await open(studentEmail)).rows.length,0);
    assert.equal(await accept(studentInvite,student,studentEmail),false);
    await deny(write(enrolled,studentInvite,'send',null,null,hash('2')),'22023',/guardian must consent/);

    assert.equal((await redeem(anotherGuardian,hash('1'))).status,'pending-approval');
    assert.equal(await visible(guardianInvite),false);
    assert.equal((await links())[0][1],'needs_new_code');
    await write(enrolled,guardianInvite,'send',null,null,hash('3'));
    assert.equal(await rpc('invite_admission',[hash('1'),null]),false);
    assert.equal((await redeem(guardian,hash('3'),false)).status,'confirm-family');
    assert.equal((await redeem(guardian,hash('3'))).status,'accepted');
    assert.equal((await redeem(guardian,hash('3'))).status,'invalid');
    assert.deepEqual((await consentView(guardianInvite,guardian,guardians.primary)).request,
      {id:studentInvite,email:studentEmail,consented:false});

    await write(otherChild,otherLink,'create','guardian',guardians.other,hash('4'));
    assert.equal(await accept(otherLink,anotherGuardian,guardians.other),true);
    assert.deepEqual(await consentView(otherLink,anotherGuardian,guardians.other),{request:null});
    await deny(consent(otherLink,anotherGuardian,guardians.other),'42501');
    await deny(consent(guardianInvite,student,studentEmail),'42501');
    await consent(guardianInvite,guardian,guardians.primary);
    await consent(guardianInvite,guardian,guardians.primary);
    const consented=(await db.query('select student_consent_by,student_consent_at from public.academyos_family_links where id=$1',[studentInvite])).rows[0];
    assert.equal(consented.student_consent_by,guardian);
    assert.ok(consented.student_consent_at);
    assert.equal((await links())[1][1],'ready_to_invite');
    assert.equal(await visible(studentInvite),false);
    await write(enrolled,studentInvite,'send',null,null,hash('5'));
    assert.equal(await visible(studentInvite),true);
    assert.equal((await redeem(unverified,hash('5'))).status,'unverified');
    assert.equal(await accept(studentInvite,unverified,studentEmail),false);
    await db.query("update public.academyos_invite_codes set expires_at=now()-interval '5 minutes' where family_link=$1",[studentInvite]);
    assert.equal(await visible(studentInvite),false);
    assert.equal((await links())[1][1],'expired');
    assert.equal(await accept(studentInvite,student,studentEmail),false);
    await write(enrolled,studentInvite,'send',null,null,hash('6'));
    assert.equal(await rpc('invite_admission',[hash('5'),null]),false);
    assert.equal(await accept(studentInvite,student,studentEmail),true);
    assert.equal(await rpc('invite_admission',[hash('6'),null]),false);
    assert.deepEqual(await links(),[[guardianInvite,'accepted'],[studentInvite,'accepted']]);
    await deny(write(enrolled,studentInvite,'send',null,null,hash('7')),'40001');
    await deny(write(enrolled,studentInvite,'cancel'),'40001');

    await write(otherChild,cancelInvite,'create','student','new-student@example.test');
    await write(otherChild,cancelInvite,'cancel');
    assert.equal((await read(otherChild)).links.some(item=>item.id===cancelInvite),false);
    await deny(consent(otherLink,anotherGuardian,guardians.other,cancelInvite),'42501');
    await write(lowerGrade,cancelledCode,'create','guardian',guardians.primary,hash('9'));
    assert.equal(await rpc('invite_admission',[hash('9'),null]),true);
    await write(lowerGrade,cancelledCode,'cancel');
    assert.equal(await rpc('invite_admission',[hash('9'),null]),false);
    assert.equal((await redeem(guardian,hash('9'))).status,'invalid');

    await rpc('issue_family_code',[owner,school,1,legacyInvite,otherChild,'guardian','legacy@example.test',hash('8')]);
    assert.equal(await visible(legacyInvite),true);
    assert.equal(await accept(legacyInvite,legacyUser,'legacy@example.test'),true);
    await db.exec('set role authenticated');
    await deny(read(enrolled),'42501');
    await deny(db.query('select * from public.academyos_visible_family_links'),'42501');
    await deny(consent(guardianInvite,guardian,guardians.primary),'42501');
    await deny(accept(studentInvite,student,studentEmail),'42501');
  } finally {
    await db.close();
  }
}

run().then(()=>console.log('Enrolled-only family invites, verified acceptance, guardian consent, expiry, resend, and legacy links passed.'))
  .catch(error=>{console.error(error);process.exitCode=1});
