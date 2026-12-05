const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText, filename);
};

const {initialState} = require('../src/features/school-setup/lib/model.ts');
const {isSameOrigin} = require('../src/server/http/request-origin.ts');
const {readParentTeacherReplyHours,replyHoursLabel} = require('../src/features/communications/lib/parent-teacher-messages.ts');
const {
  schoolAdminWorkspace, schoolAdminConfiguration, hasOperationalChanges, preservesDepartmentRecords,
  setupFileFolder, hasSetupFile, validSetupFileChanges, validSetupUpload,
} = require('../src/features/school-setup/lib/school-admin.ts');

const workspaceId = '01234567-1000-4000-8000-000000000001';
const filename = '01234567-1000-4000-8000-000000000002.png';
const legacyCampusFile = workspaceId + '/c1/' + filename;
const taskFile = workspaceId + '/old-task/' + filename;
const certificate = workspaceId + '/school-certificates/' + filename;
const attachment = path => ({id: filename, name: 'sample.png', type: 'image/png', size: 1000, storage: 'cloud', path});
const state = structuredClone(initialState);
state.members.unshift({id:'owner', name:'Example Owner', email:'owner@example.com', role:'Director', status:'Active'});
state.departments = [{id:'finance', name:'Finance', description:'', templateId:'finance'}];
state.departmentRecords = [{departmentId:'finance', title:'Private finance record'}];
state.staffTasks = [{title:'Private staff task', submissions:[{attachment:attachment(taskFile)}]}];
state.campuses[0].photo = attachment(legacyCampusFile);
state.activity = [{id:'old-activity', text:'A private operational change'}];
state.setupActivity = [{id:'setup', text:'Campus saved'}];
state.legacyOpsData = {private:'Only the server sees this'};

const {configuration, lockedDepartmentIds} = schoolAdminWorkspace({id:workspaceId, configuration:state}, 'owner@example.com');
assert.equal(configuration.members[0].role,'School Admin');
assert.equal(configuration.members[1].role,state.members[1].role);
assert.deepEqual(lockedDepartmentIds,['finance']);
assert.deepEqual(configuration.activity,state.setupActivity);
assert.equal(Object.hasOwn(configuration,'legacyOpsData'),false);
assert.equal(Object.hasOwn(configuration,'departmentRecords'),false);
assert.equal(Object.hasOwn(configuration,'staffTasks'),false);
assert.equal(hasOperationalChanges(configuration),false);
assert.equal(hasOperationalChanges({...configuration,departmentRecords:[]}),true);
assert.equal(hasOperationalChanges({...configuration,staffTasks:[]}),true);

const draft = structuredClone(configuration);
draft.school.name = 'Updated School';
draft.activity = [{id:'new-setup',text:'School profile saved'}];
draft.departments[0].name = 'School Finance';
const saved = schoolAdminConfiguration(state,draft,'owner@example.com');
assert.deepEqual(saved.departmentRecords,state.departmentRecords);
assert.deepEqual(saved.staffTasks,state.staffTasks);
assert.deepEqual(saved.activity,state.activity);
assert.deepEqual(saved.setupActivity,draft.activity);
assert.deepEqual(saved.legacyOpsData,state.legacyOpsData);
assert.equal(saved.school.name,'Updated School');
assert.equal(saved.members[0].role,'Director');

const replyHours = readParentTeacherReplyHours({days:['Fri','Tue','Thu','Wed','Mon'],startsAt:'08:45',endsAt:'15:30'});
assert.deepEqual(replyHours,{days:['Mon','Tue','Wed','Thu','Fri'],startsAt:'08:45',endsAt:'15:30'});
assert.equal(replyHoursLabel(replyHours),'Mon–Fri, 08:45–15:30');
assert.equal(replyHoursLabel({...replyHours,days:['Mon','Wed','Sat']}),'Mon, Wed, Sat, 08:45–15:30');
for (const invalid of [undefined,null,false,{...replyHours,days:[]},{...replyHours,days:['Tue','Tue']},
  {...replyHours,days:['Someday']},{...replyHours,startsAt:'25:00'},{...replyHours,startsAt:'8:45'},
  {...replyHours,endsAt:'08:45'},{...replyHours,endsAt:'08:15'},{...replyHours,timezone:'UTC'}]) {
  assert.equal(readParentTeacherReplyHours(invalid),null);
}
assert.equal(Object.hasOwn(configuration,'parentTeacherReplyHours'),false);
const withReplyHours = schoolAdminConfiguration(state,{...draft,parentTeacherReplyHours:replyHours},'owner@example.com');
assert.deepEqual(withReplyHours.parentTeacherReplyHours,replyHours);
assert.equal(withReplyHours.school.timezone,state.school.timezone);
assert.deepEqual(schoolAdminWorkspace({configuration:withReplyHours},'owner@example.com').configuration.parentTeacherReplyHours,replyHours);
assert.deepEqual(schoolAdminConfiguration(withReplyHours,draft,'owner@example.com').parentTeacherReplyHours,replyHours);
assert.equal(schoolAdminConfiguration(withReplyHours,{...draft,parentTeacherReplyHours:null},'owner@example.com').parentTeacherReplyHours,null);

assert.equal(preservesDepartmentRecords(state,draft),true);
assert.equal(preservesDepartmentRecords(state,{...draft,departments:[]}),false);
assert.equal(preservesDepartmentRecords(state,{...draft,departments:[{...draft.departments[0],templateId:'library'}]}),false);

assert.equal(setupFileFolder(state,{kind:'campus',campusId:'c1'}),'campus-c1');
assert.equal(setupFileFolder(state,{kind:'campus',campusId:'another-school'}),undefined);
const newCampusId='01234567-1000-4000-8000-000000000003';
assert.equal(setupFileFolder(state,{kind:'campus',campusId:newCampusId}),undefined);
assert.equal(setupFileFolder(state,{kind:'campus',campusId:newCampusId,newCampus:true}),'campus-'+newCampusId);
assert.equal(setupFileFolder(state,{kind:'campus',campusId:'../another-school',newCampus:true}),undefined);
assert.equal(setupFileFolder(state,{kind:'campus',campusId:'another-school',newCampus:true}),undefined);
const campusFile=workspaceId+'/campus-'+newCampusId+'/'+filename;
const newCampusDraft={...draft,campuses:[...draft.campuses,{id:newCampusId,name:'East campus',city:'Delhi',code:'EAST',photo:attachment(campusFile)}]};
assert.equal(validSetupFileChanges(state,newCampusDraft,workspaceId),true);
assert.equal(hasSetupFile(state,campusFile,workspaceId),false,'Unsaved draft uploads must not become readable school records.');
const secondCampusFile=workspaceId+'/campus-'+newCampusId+'/01234567-1000-4000-8000-000000000004.png';
const galleryDraft={...newCampusDraft,campuses:[...draft.campuses,{...newCampusDraft.campuses.at(-1),photos:[attachment(campusFile),attachment(secondCampusFile)]}]};
assert.equal(validSetupFileChanges(state,galleryDraft,workspaceId),true);
assert.equal(hasSetupFile(galleryDraft,secondCampusFile,workspaceId),true,'Saved gallery photos must be accessible through private school storage.');
assert.equal(hasSetupFile(galleryDraft,secondCampusFile,'another-school'),false);
const unsafeGallery={...galleryDraft,campuses:[...draft.campuses,{...galleryDraft.campuses.at(-1),photos:[attachment(campusFile),attachment('another-school/campus-'+newCampusId+'/'+filename)]}]};
assert.equal(validSetupFileChanges(state,unsafeGallery,workspaceId),false,'Gallery uploads must stay in the owning school.');
assert.equal(validSetupFileChanges(state,{...newCampusDraft,campuses:[...draft.campuses,{...newCampusDraft.campuses.at(-1),photo:attachment('another-school/campus-'+newCampusId+'/'+filename)}]},workspaceId),false);
assert.equal(hasSetupFile(state,legacyCampusFile,workspaceId),true);
assert.equal(hasSetupFile(state,taskFile,workspaceId),false);
assert.equal(hasSetupFile(state,legacyCampusFile,'another-school'),false);
assert.equal(validSetupFileChanges(state,draft,workspaceId),true);
assert.equal(validSetupFileChanges(state,{...draft,brand:{...draft.brand,logo:attachment(taskFile)}},workspaceId),false);
assert.equal(validSetupFileChanges(state,{...draft,achievements:[{certificate:attachment(certificate)}]},workspaceId),true);
assert.equal(validSetupUpload({kind:'logo'}, {name:'sample.pdf',size:5000}),false);
assert.equal(validSetupUpload({kind:'certificate'}, {name:'sample.pdf',size:5000}),true);
const localRequest = origin => ({
  headers:new Headers({host:'127.0.0.1:3000',origin}),
  nextUrl:new URL('http://localhost:3000/api/workspace'),
});
assert.equal(isSameOrigin(localRequest('http://127.0.0.1:3000')),true);
assert.equal(isSameOrigin(localRequest('http://localhost:3000')),false);
assert.equal(isSameOrigin(localRequest('http://127.0.0.1:3001')),false);
console.log('PASS: structural data projection, distinct roster roles, operational data preservation, and private setup files.');
