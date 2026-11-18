const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
function load(file,mocks){const exports={};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;vm.runInNewContext(code,{exports,require:name=>{if(name in mocks)return mocks[name];if(name.endsWith('.css'))return {};return require(name)}});return exports;}
const {staffDestination}=load('src/lib/account-routing.ts',{});
assert.equal(staffDestination('Teacher'),'/teacher');assert.equal(staffDestination('Finance'),'/staff');
let user={id:'teacher-user'},account={workspaceId:'school-1',member:{role:'Teacher',name:'Teacher',email:'teacher@example.invalid'}};
const {default:layout}=load('src/app/teacher/layout.tsx',{
 '@/components/teacher/teacher-context':{TeacherProvider:'provider'},'@/components/teacher/teacher-shell':{TeacherShell:'shell'},
 'next/headers':{cookies:async()=>({get:()=>({value:'school-1'})})},'next/navigation':{redirect:destination=>{throw new Error('REDIRECT '+destination)}},
 '@/lib/supabase/config':{liveSupabase:true},'@/lib/supabase/server':{serverSupabase:async()=>({auth:{getUser:async()=>({data:{user}})}})},
 '@/lib/supabase/staff':{staffAccount:async id=>{assert.equal(id,'teacher-user');return account}},
});
(async()=>{const tree=await layout({children:'dashboard'});assert.equal(tree.props.account,account);assert.equal(tree.props.children.type,'shell');user=null;await assert.rejects(()=>layout({children:null}),/REDIRECT \/login/);user={id:'teacher-user'};account=null;await assert.rejects(()=>layout({children:null}),/REDIRECT \/staff/);account={member:{role:'Finance'}};await assert.rejects(()=>layout({children:null}),/REDIRECT \/staff/);console.log('PASS: teacher routing, account passed to dashboard, unauthenticated rejection, revoked membership rejection and non-teacher rejection.');})().catch(error=>{console.error(error);process.exit(1)});
