const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
function load(file,mocks){const exports={};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;vm.runInNewContext(code,{exports,require:name=>{if(name in mocks)return mocks[name];if(name.endsWith('.css'))return {};return require(name)}});return exports;}
const {staffDestination}=load('src/features/account/lib/account-routing.ts',{});
assert.equal(staffDestination('Teacher'),'/teacher');assert.equal(staffDestination('Finance'),'/staff');
let user={id:'teacher-user',user_metadata:{}},account={workspaceId:'school-1',member:{role:'Teacher',name:'Teacher',email:'teacher@example.invalid'}};
const {default:layout}=load('src/app/teacher/layout.tsx',{
 '@/components/teacher/teacher-context':{TeacherProvider:'provider'},'@/components/teacher/teacher-shell':{TeacherShell:'shell'},
 'next/headers':{cookies:async()=>({get:()=>({value:'school-1'})})},'next/navigation':{redirect:destination=>{throw new Error('REDIRECT '+destination)}},
 '@/lib/supabase/config':{liveSupabase:true},'@/lib/supabase/server':{serverSupabase:async()=>({auth:{getUser:async()=>({data:{user}})}})},
 '@/lib/supabase/admin':{adminSupabase:()=>({storage:{}})},
 '@/lib/campuses':{schoolLogoObjectPath:()=>undefined},
 '@/lib/staff-tasks':{schoolFilesBucket:'staff-task-submissions'},
 '@/lib/teacher/profile-photo':{teacherPhotoPath:()=>undefined,teacherPhotoBucket:'teacher-profile-photos'},
 '@/lib/supabase/staff':{staffAccount:async id=>{assert.equal(id,'teacher-user');return account}},
});
(async()=>{const tree=await layout({children:'dashboard'});assert.equal(tree.props.account.workspaceId,account.workspaceId);assert.equal(tree.props.account.member.name,account.member.name);assert.equal(tree.props.account.member.role,'Teacher');assert.equal(tree.props.children.type,'shell');user=null;await assert.rejects(()=>layout({children:null}),/REDIRECT \/login/);user={id:'teacher-user'};account=null;await assert.rejects(()=>layout({children:null}),/REDIRECT \/staff/);account={member:{role:'Finance'}};await assert.rejects(()=>layout({children:null}),/REDIRECT \/staff/);console.log('PASS: teacher routing, account passed to dashboard, unauthenticated rejection, revoked membership rejection and non-teacher rejection.');})().catch(error=>{console.error(error);process.exit(1)});

const {teacherPages,connectedTeacherPages}=load('src/features/teacher/lib/model.ts',{});
assert.deepEqual(Array.from(connectedTeacherPages,page=>page.id),Array.from(teacherPages,page=>page.id));
assert.equal(connectedTeacherPages.find(page=>page.id==='work').label,'Assigned work');
assert.equal(teacherPages.length,9);

// Exercise the server projection against two schools, including overlapping member IDs.
assert.equal(staffDestination('Director'),'/director');
assert.equal(staffDestination('School leader'),'/staff');
const membership={workspace_id:'a',member_id:'d',email:'d@example.invalid',user_id:'u',status:'accepted'};
const director={id:'d',name:'Director',role:'Director',status:'Active',email:membership.email};
const teacher={id:'t',name:'Teacher',role:'Teacher',status:'Active',departmentId:'dept'};
const configuration={members:[director,teacher,{...teacher,id:'inactive',status:'Revoked'}],
 academic:{name:'2026'},departments:[{id:'dept',name:'Music'}],campuses:[{name:'Main',staffIds:['t']}],
 staffTasks:[{id:'x',memberId:'t',title:'Recital',description:'Prepare programme',dueDate:'2026-12-01',status:'Assigned',submissions:['private']},{id:'y',memberId:'d',title:'Other work'}]};
const rows={academyos_invitations:[membership],academyos_workspaces:[
 {id:'a',slug:'a',school_name:'School A',configuration},
 {id:'b',slug:'b',school_name:'School B',configuration},
]};
function from(table){
 let selected=rows[table];
 const query={select(){return query},eq(field,value){selected=selected.filter(row=>row[field]===value);return query},
 in(field,values){selected=selected.filter(row=>values.includes(row[field]));return query},order(){return query},
 then(resolve){resolve({data:selected,error:null})}};
 return query;
}
const {directorOverview}=load('src/server/tenancy/staff.ts',{'server-only':{},'./admin':{adminSupabase:()=>({from})}});
(async()=>{
 const view=await directorOverview('u','a');
 assert.equal(view.school,'School A');
 assert.equal(view.teachers.length,1);
 const [seen]=view.teachers;
 assert.equal(seen.department,'Music');
 assert.equal(seen.campuses.join(','),'Main');
 assert.equal(seen.tasks.length,1);
 assert.equal(seen.tasks[0].title,'Recital');
 assert.equal(seen.tasks[0].submissions,undefined);
 assert.equal(await directorOverview('u','b'),null);
 assert.equal(await directorOverview('other','a'),null);
 director.role='Teacher';
 assert.equal(await directorOverview('u','a'),null);
 director.role='Director';director.status='Revoked';
 assert.equal(await directorOverview('u','a'),null);
 console.log('PASS: director oversight is school-scoped, read-only in projection and restricted to active directors.');
})().catch(error=>{console.error(error);process.exit(1)});
