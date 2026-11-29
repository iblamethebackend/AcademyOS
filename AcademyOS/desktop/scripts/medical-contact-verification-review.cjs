// Run from the desktop project with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const migration = name => fs.readFileSync('supabase/migrations/'+name,'utf8');
const key = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,other,north,south,parent,teacher,director,link,siblingLink,otherLink] = Array.from({length:10},(_,i)=>key(i+1));
const member = (id,role) => ({id,role,email:id+'@example.test',status:'Active'});
const configuration = {
  school:{timezone:'Asia/Kolkata'},brand:{parentPortal:true},
  members:[member('north','Medical Room'),member('south','Medical Room'),member('teacher','Teacher'),member('director','Director')],
  campuses:[{id:'north',staffIds:['north','teacher']},{id:'south',staffIds:['south','north']},{id:'east',staffIds:['south']}],
  students:[{id:'first'},{id:'second'},{id:'third'},{id:'unassigned'}],
  classes:[{campusId:'north',studentIds:['first','second']},{campusId:'south',studentIds:['third']}],
};
const firstContact={name:'Mira Test',relationship:'Guardian',phone:'+91 90000 12345'};
const secondContact={name:'Sam Test',relationship:'Relative',phone:'90000 54321'};

function definition(file,name) {
  const source=migration(file);
  const start=source.indexOf('create function public.'+name+'(');
  assert(start>=0,name);
  return source.slice(start,source.indexOf('$$;',start)+3);
}

async function main() {
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;"
      +"create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);"
      +"create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);"
      +"create table public.academyos_family_links(id uuid primary key,workspace_id uuid,student_id text,role text,user_id uuid,email text,accepted_at timestamptz,revoked_at timestamptz);");
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_member'));
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_campuses'));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    await db.exec(definition('20261130160000_medical_room.sql','academyos_medical_staff_scope'));
    await db.exec(migration('20261130170000_medical_health_profiles.sql'));
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,other,parent,configuration]);
    for(const [id,actor] of [['north',north],['south',south],['teacher',teacher],['director',director]]) {
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,id,actor,id+'@example.test']);
    }
    for(const [id,workspace,student] of [[link,school,'first'],[siblingLink,school,'second'],[otherLink,other,'first']]) {
      await db.query("insert into public.academyos_family_links values($1,$2,$3,'guardian',$4,'parent@example.test',now(),null)",[id,workspace,student,parent]);
    }
    const call=async(name,args)=>(await db.query(
      'select public.academyos_'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as value',args
    )).rows[0].value;
    const guardian=(childLink=link,actor=parent)=>[childLink,actor,'parent@example.test'];
    const read=(childLink,actor)=>call('guardian_read_health_profile',guardian(childLink,actor));
    const edit=(revision,contacts,extras=[],childLink=link)=>call('guardian_update_health_profile',[
      ...guardian(childLink),revision,'Sample allergy','','',JSON.stringify(contacts),...extras,
    ]);
    const scoped=(actor=north,memberId='north',campus='north',student='first',workspace=school)=>[workspace,1,actor,memberId,campus,student];
    const staff=(identity=scoped())=>call('staff_read_health_profile',identity);
    const verify=(revision,contact,verified,identity=scoped())=>call('verify_emergency_contact',[...identity,revision,contact,verified]);
    const stats=(campus=null,actor=north,memberId='north',workspace=school)=>
      call('medical_emergency_contact_summary',[workspace,1,actor,memberId,campus]);

    assert.equal(await edit(0,[firstContact]),true);
    await db.exec(migration('20261201150000_medical_health_profile_contact_verification.sql'));
    const legacy=(await read()).profile;
    assert.deepEqual([legacy.bloodGroup,legacy.familyDoctor,legacy.contacts,legacy.revision],['','',[firstContact],1]);
    assert.deepEqual(await read(siblingLink),{profile:null});

    for(const role of ['anon','authenticated','service_role']) {
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_health_profiles'),{code:'42501'});
      await assert.rejects(db.exec('select * from public.academyos_emergency_contact_summary_audit'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_emergency_contact_summary_audit'),{code:'42501'});
      if(role!=='service_role'){
        await assert.rejects(verify(1,0,true),{code:'42501'});
        await assert.rejects(stats(),{code:'42501'});
      }
    }
    assert.equal(await read(link,teacher),null);
    await assert.rejects(edit(1,[firstContact],['Z+','Doctor']),{code:'22023'});
    await assert.rejects(edit(1,[firstContact],['A+','z'.repeat(201)]),{code:'22023'});
    assert.equal(await edit(1,[{...firstContact,verifiedAt:'2026-11-01T01:00:00Z'},secondContact],[' AB+ '.trim(),' Dr Mira ']),true);
    assert.deepEqual((await read()).profile.contacts,[firstContact,secondContact]);
    await assert.rejects(verify(2,0,true,scoped(south,'south')),{code:'42501'});
    await assert.rejects(verify(2,0,true,scoped(teacher,'teacher')),{code:'42501'});
    await assert.rejects(verify(2,0,true,scoped(north,'north','north','first',other)),{code:'42501'});
    await assert.rejects(verify(2,2,true),{code:'22023'});
    await assert.rejects(stats('north',south,'south'),{code:'42501'});
    await assert.rejects(stats(null,director,'director'),{code:'42501'});
    assert.deepEqual(await stats(),{studentCount:3,verifiedCount:0});
    assert.deepEqual(await stats('east',south,'south'),{studentCount:0,verifiedCount:0});
    assert.equal(await verify(2,0,true),true);
    const verified=(await staff()).profile;
    assert.deepEqual([verified.bloodGroup,verified.familyDoctor,verified.revision],['AB+','Dr Mira',3]);
    assert(Number.isFinite(Date.parse(verified.contacts[0].verifiedAt)));
    assert.equal(verified.contacts[1].verifiedAt,undefined);
    assert.deepEqual((await read()).profile,verified);
    assert.deepEqual(await stats('north'),{studentCount:2,verifiedCount:1});
    assert.deepEqual(await stats('south'),{studentCount:1,verifiedCount:0});
    assert.deepEqual(await stats(),{studentCount:3,verifiedCount:1});
    await assert.rejects(edit(2,[secondContact]),{code:'40001'});
    await assert.rejects(verify(2,0,false),{code:'40001'});

    // Old clients omit both added fields. Reordering keeps the verification with the contact.
    assert.equal(await edit(3,[secondContact,firstContact]),true);
    const reordered=(await read()).profile;
    assert.deepEqual([reordered.bloodGroup,reordered.familyDoctor,reordered.contacts[1].verifiedAt],
      ['AB+','Dr Mira',verified.contacts[0].verifiedAt]);
    assert.equal(await verify(4,1,false),true);
    assert.deepEqual(await stats('north'),{studentCount:2,verifiedCount:0});
    assert.equal(await verify(5,1,true),true);
    assert.equal(await edit(6,[secondContact,{...firstContact,phone:'90000 12346'}],['','']),true);
    const changed=(await read()).profile;
    assert.deepEqual([changed.bloodGroup,changed.familyDoctor,changed.contacts[1].verifiedAt],['','',undefined]);
    assert.deepEqual(await stats('north'),{studentCount:2,verifiedCount:0});
    assert.deepEqual(await stats('south'),{studentCount:1,verifiedCount:0});

    await db.exec('reset role');
    const {rows:audit}=await db.query("select actor_id,student_id,purpose,revision,contact_index from public.academyos_health_profile_audit order by id");
    assert(audit.some(row=>row.purpose==='guardian_read'&&row.revision===3&&row.actor_id===parent));
    assert(audit.some(row=>row.purpose==='medical_staff_read'&&row.revision===3&&row.actor_id===north));
    assert.deepEqual(audit.filter(row=>row.purpose.startsWith('emergency_contact_')).map(row=>[row.purpose,row.actor_id,row.revision,row.contact_index]),[
      ['emergency_contact_verified',north,3,0],['emergency_contact_unverified',north,5,1],['emergency_contact_verified',north,6,1],
    ]);
    const {rows:aggregateAudit}=await db.query('select actor_id,campus_ids,student_count,verified_count from public.academyos_emergency_contact_summary_audit');
    assert.equal(aggregateAudit.length,8);
    assert(aggregateAudit.some(row=>row.actor_id===north&&row.campus_ids.join(',')==='north,south'&&row.student_count===3&&row.verified_count===1));
    assert(aggregateAudit.some(row=>row.actor_id===south&&row.campus_ids.join(',')==='east'&&row.student_count===0&&row.verified_count===0));

    await db.exec("alter table public.academyos_health_profile_audit add constraint test_health_audit_failure check(purpose='guardian_update') not valid");
    await db.exec('alter table public.academyos_emergency_contact_summary_audit add constraint test_summary_audit_failure check(false) not valid');
    await db.exec('set role service_role');
    await assert.rejects(read(),{code:'23514'});
    await assert.rejects(staff(),{code:'23514'});
    await assert.rejects(verify(7,1,true),{code:'23514'});
    await assert.rejects(stats(),{code:'23514'});
    await db.exec('reset role');
    const {rows:[saved]}=await db.query("select revision,emergency_contacts from public.academyos_health_profiles where workspace_id=$1 and student_id='first'",[school]);
    assert.equal(saved.revision,7);
    assert.equal(saved.emergency_contacts[1].verifiedAt,undefined);
    console.log('PASS health profile upgrade, guardian edits, staff-only verification, campus aggregate and atomic audit enforcement.');
  } finally { await db.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
