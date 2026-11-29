// Run from the desktop project with @electric-sql/pglite installed or PGLITE_MODULE set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {PGlite} = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const migration = name => fs.readFileSync('supabase/migrations/'+name,'utf8');
const key = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [school,other,director,principal,medical,unassigned] = Array.from({length:6},(_,i)=>key(i+1));
const identities=[['director',director,'Director'],['principal',principal,'Principal'],['medical',medical,'Medical Room'],['unassigned',unassigned,'Director']];
const configuration={
  school:{timezone:'Asia/Kolkata'},
  members:identities.map(([id,,role])=>({id,role,email:id+'@example.test',status:'Active'})),
  campuses:[
    {id:'north',name:'North Campus',staffIds:['director','principal','medical']},
    {id:'south',name:'South Campus',inChargeId:'principal',staffIds:[]},
    {id:'east',name:'East Campus',staffIds:['principal']},
    {id:'private',name:'Unassigned Campus',staffIds:[]},
  ],
  students:['ami','sam','lee','other-student','unrostered'].map(id=>({id,name:'Fixture '+id})),
  classes:[
    {campusId:'north',studentIds:['ami','sam']},{campusId:'south',studentIds:['lee']},
    {campusId:'private',studentIds:['other-student']},
  ],
};

function definition(file,name) {
  const source=migration(file);
  const start=source.indexOf('create function public.'+name+'(');
  assert(start>=0,name);
  return source.slice(start,source.indexOf('$$;',start)+3);
}

async function main() {
  const db=new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;"
      +"create table public.academyos_workspaces(id uuid primary key,owner_id uuid,revision integer,configuration jsonb);"
      +"create table public.academyos_invitations(workspace_id uuid,member_id text,user_id uuid,email text,status text);");
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_member'));
    await db.exec(definition('20261126021900_shared_approvals.sql','academyos_approval_campuses'));
    await db.exec(definition('20261126012000_school_certificates.sql','academyos_certificate_campus'));
    for(const file of ['20261130160000_medical_room.sql','20261130200000_medical_camps.sql',
      '20261130210000_medical_camp_attendance.sql','20261201170000_medical_leadership_campus_trends.sql']) {
      await db.exec(migration(file));
    }
    await db.query('insert into public.academyos_workspaces values($1,$3,1,$4),($2,$3,1,$4)',[school,other,director,configuration]);
    for(const [id,actor] of identities) {
      await db.query("insert into public.academyos_invitations values($1,$2,$3,$4,'accepted')",[school,id,actor,id+'@example.test']);
    }
    const [today]= (await db.query("select (statement_timestamp() at time zone 'Asia/Kolkata')::date::text as day")).rows.map(row=>row.day);
    let sequence=20;
    const visit=(campus,offset,callback=false,workspace=school)=>db.query(
      "insert into public.academyos_medical_visits(id,workspace_id,campus_id,student_id,student_name,visited_on,visited_at,reason,care_given,sent_home,callback_required) "
      +"values($1,$2,$3,'ami','Sensitive visit name',$4::date+$5::integer,clock_timestamp(),'Sensitive reason','Sensitive care',false,$6)",
      [key(sequence++),workspace,campus,today,offset,callback]
    );
    await visit('north',-28,true);
    await visit('north',-27);
    await visit('north',-21);
    await visit('north',-20);
    await visit('north',-6);
    await visit('north',0);
    await visit('north',1);
    await visit('south',0,true);
    await visit('private',0,true);
    await visit('north',0,true,other);

    async function camp(campus,offset,attendees,{workspace=school,kind='vaccination'}={}) {
      const id=key(sequence++);
      await db.query("insert into public.academyos_medical_camps(id,workspace_id,campus_id,kind,title,venue,camp_on,starts_at,ends_at,created_by,updated_by) "
        +"values($1,$2,$3,$4,'Sensitive camp title','Sensitive venue',$5::date+$6::integer,'09:00','10:00',$7,$7)",
        [id,workspace,campus,kind,today,offset,medical]);
      for(const [student,status] of attendees) await db.query(
        "insert into public.academyos_medical_camp_attendance(camp_id,student_id,student_name,student_reference,status,vaccine,batch,updated_by) "
        +"values($1,$2,'Sensitive vaccination name','sensitive reference',$3,$4,$5,$6)",
        [id,student,status,status==='vaccinated'?'Sensitive vaccine':'',status==='vaccinated'?'Sensitive batch':'',medical]
      );
    }
    await camp('north',-40,[['ami','vaccinated'],['sam','voided'],['unrostered','vaccinated']]);
    await camp('north',-1,[['ami','vaccinated'],['sam','attended']]);
    await camp('north',1,[['sam','vaccinated']]);
    await camp('north',-1,[['sam','vaccinated']],{workspace:other});
    await camp('north',-1,[['sam','vaccinated']],{kind:'health'});
    await camp('south',-1,[['lee','vaccinated'],['sam','vaccinated']]);
    await camp('private',-1,[['other-student','vaccinated']]);

    const run=(id,actor,role,campus=null,workspace=school,revision=1,view='summary')=>db.query(
      'select public.academyos_medical_staff($1,$2,$3,$4,$5,$6,$7,null,\'\',0) as value',
      [workspace,revision,actor,id,role,view,campus]
    ).then(result=>result.rows[0].value);
    for(const role of ['anon','authenticated','service_role']){
      await db.exec('set role '+role);
      await assert.rejects(db.exec('select * from public.academyos_medical_leadership_summary_audit'),{code:'42501'});
      await assert.rejects(db.exec('delete from public.academyos_medical_leadership_summary_audit'),{code:'42501'});
      if(role!=='service_role') await assert.rejects(run('director',director,'Director'),{code:'42501'});
    }
    await assert.rejects(db.query('select public.academyos_medical_leadership_summary($1,1,$2,\'director\',\'Director\',null)',[school,director]),{code:'42501'});
    await assert.rejects(run('director',director,'Director','south'),{code:'42501'});
    await assert.rejects(run('principal',principal,'Principal','private'),{code:'42501'});
    await assert.rejects(run('medical',medical,'Principal'),{code:'42501'});
    await assert.rejects(run('medical',medical,'Medical Room'),{code:'22023'});
    await assert.rejects(run('director',director,'Director',null,other),{code:'42501'});
    await assert.rejects(run('director',director,'Director',null,school,2),{code:'40001'});
    const result=await run('director',director,'Director');
    const [north]=result.campusMetrics;
    assert.equal(result.today,today);
    assert.deepEqual(result.campuses,[{id:'north',name:'North Campus'}]);
    assert.deepEqual(result.counts,{today:1,callbacks:1});
    assert.deepEqual([north.campusId,north.students,north.vaccinated],['north',2,1]);
    assert.deepEqual(north.visitWeeks.map(week=>week.visits),[2,1,0,2]);
    const day=offset=>new Date(Date.parse(today+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
    assert.deepEqual(north.visitWeeks.map(week=>[week.from,week.through]),[0,1,2,3].map(i=>[day(-27+i*7),day(-21+i*7)]));
    assert(!JSON.stringify(result).includes('Sensitive'));
    const overview=await run('principal',principal,'Principal');
    assert.deepEqual(overview.counts,{today:2,callbacks:2});
    assert.deepEqual(overview.campusMetrics.map(c=>[c.campusId,c.students,c.vaccinated,c.visitWeeks.map(week=>week.visits)]),[
      ['east',0,0,[0,0,0,0]],['north',2,1,[2,1,0,2]],['south',1,1,[0,0,0,1]],
    ]);
    const south=await run('principal',principal,'Principal','south');
    assert.deepEqual(south.counts,{today:1,callbacks:1});
    assert.deepEqual(south.campusMetrics,[overview.campusMetrics[2]]);
    assert.deepEqual(south.campuses,overview.campuses);
    const empty=await run('unassigned',unassigned,'Director');
    assert.deepEqual(empty,{campuses:[],today,counts:{today:0,callbacks:0},campusMetrics:[]});
    const medicalContext=await run('medical',medical,'Medical Room',null,school,1,'context');
    assert.deepEqual(medicalContext,{campuses:[{id:'north',name:'North Campus'}],today});
    const medicalLog=await run('medical',medical,'Medical Room',null,school,1,'log');
    assert.equal(medicalLog.records.length,1);
    assert.equal(medicalLog.records[0].studentName,'Sensitive visit name');
    await db.exec('reset role');
    const {rows:visitAudit}=await db.query("select actor_id,purpose from public.academyos_medical_access_log");
    assert.deepEqual(visitAudit,[{actor_id:medical,purpose:'visit_log'}]);

    const {rows:audit}=await db.query('select actor_id,member_id,leadership_role,campus_ids,summary from public.academyos_medical_leadership_summary_audit');
    const ledger=new Map(audit.map(row=>[row.actor_id+'/'+row.campus_ids.join(','),row]));
    assert.equal(audit.length,4);
    for(const [actor,member,leadership,campuses,summary] of [
      [director,'director','Director',['north'],result],[principal,'principal','Principal',['east','north','south'],overview],
      [principal,'principal','Principal',['south'],south],[unassigned,'unassigned','Director',[],empty],
    ]){
      assert.deepEqual(ledger.get(actor+'/'+campuses.join(',')),{
        actor_id:actor,member_id:member,leadership_role:leadership,campus_ids:campuses,summary,
      });
    }
    await db.exec('alter table public.academyos_medical_leadership_summary_audit add constraint test_audit_failure check(false) not valid');
    await db.exec('set role service_role');
    await assert.rejects(run('director',director,'Director'),{code:'23514'});
    await assert.rejects(run('unassigned',unassigned,'Director'),{code:'23514'});
    console.log('PASS leadership trends, unique vaccinated roster, assigned campuses, aggregate-only responses, exact audit and failure handling.');
  } finally { await db.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
