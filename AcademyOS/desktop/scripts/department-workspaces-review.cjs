const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const cache=new Map();
function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(source,{exports,Date,require:name=>name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):require(name)});return exports;}
const {departmentTemplates,departmentTemplate,departmentHref}=load('src/features/school-setup/lib/department-workspaces.ts');
const {departmentInfo}=load('src/features/school-setup/lib/workspace.ts');
const {validDepartmentConfiguration:valid}=load('src/features/school-setup/lib/departments.ts');
const {initialState}=load('src/features/school-setup/lib/model.ts');
assert.equal(departmentTemplates.length,Object.keys(departmentInfo).length+1);
for(const name of Object.keys(departmentInfo))assert.notEqual(departmentTemplate({name}).id,'custom',name+' needs a dedicated workspace');
assert.equal(departmentTemplate({name:'Renamed accounts',templateId:'finance'}).id,'finance');
assert.equal(departmentTemplate({name:'Robotics club'}).id,'custom');
assert.equal(departmentHref('a/b'),'/workspace/departments/a%2Fb');
for(const template of departmentTemplates){
 const department={id:'department',name:template.name,description:'',templateId:template.id};
 for(const module of template.modules){
  const values=Object.fromEntries(module.fields.map(f=>[f.key,f.type==='date'?'2026-12-10':f.type==='money'?'120050':f.type==='number'?'12':'Example value']));
  const record={id:'record',departmentId:department.id,moduleId:module.id,title:'A real department record',status:module.statuses[0],ownerId:'',dueDate:'2026-12-10',notes:'',values,createdAt:new Date().toISOString()};
  const state={...initialState,members:[],departments:[department],departmentRecords:[record]};
  assert(valid(state),template.name+' / '+module.label);
  assert(!valid({...state,departmentRecords:[record,record]}),'Duplicate record accepted');
  assert(!valid({...state,departmentRecords:[{...record,departmentId:'other-school'}]}),'Orphan record accepted');
  assert(!valid({...state,departmentRecords:[{...record,status:'Invented'}]}),'Invalid workflow status accepted');
  assert(!valid({...state,departmentRecords:[{...record,dueDate:'2026-02-30'}]}),'Impossible date accepted');
  assert(!valid({...state,departmentRecords:[{...record,values:{...values,unknown:'injected'}}]}),'Unknown field accepted');
  for(const f of module.fields){
   if(f.required)assert(!valid({...state,departmentRecords:[{...record,values:{...values,[f.key]:''}}]}));
   if(f.type==='money')for(const bad of ['-1','12.50','Infinity','999999999999999999999'])assert(!valid({...state,departmentRecords:[{...record,values:{...values,[f.key]:bad}}]}),'Invalid minor-unit amount accepted');
  }
 }
}
assert(valid({...initialState,departments:[]}),'Existing schools without workspace records must still load');
console.log(`PASS: ${departmentTemplates.length} templates, all modules, renamed/custom departments, persistence validation, invalid dates, workflows, isolation and money in minor units.`);
