const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText, filename);
};

const {initialState} = require('../src/features/school-setup/lib/model.ts');
const {schoolAdminConfiguration,schoolAdminWorkspace} = require('../src/features/school-setup/lib/school-admin.ts');
const {
  assignedWorkspaceRoles, memberHasRole, operationalRoles, readAdditionalWorkspaceRoles, setWorkspaceRoles,
} = require('../src/features/people/lib/workspace-roles.ts');

const state = structuredClone(initialState);
const owner = {id:'owner-member',email:'owner@example.com',name:'Sample owner',role:'School leader',status:'Active'};
const staff = {id:'staff-member',email:'staff@example.com',name:'Sample staff',role:'Teacher',status:'Active'};
state.members = [owner,staff];
const updatedAt = '2026-01-30T00:00:00Z';

assert.deepEqual(operationalRoles(state,owner,'owner-account',false),[]);
assert.deepEqual(operationalRoles(state,staff,'staff-account',true),['Teacher']);
assert.deepEqual(operationalRoles(state,staff,'staff-account',false),[]);
assert.equal(readAdditionalWorkspaceRoles(['Teacher','Teacher']),null);
assert.equal(readAdditionalWorkspaceRoles(['School Admin']),null);
assert.deepEqual(readAdditionalWorkspaceRoles([]),[]);
assert.deepEqual(readAdditionalWorkspaceRoles(['Teacher','Director']),['Teacher','Director']);

state.roleAssignments = setWorkspaceRoles(state,staff.id,'staff-account',['Director'],updatedAt);
state.roleAssignments = setWorkspaceRoles(state,owner.id,'owner-account',['Teacher'],updatedAt);
assert.deepEqual(assignedWorkspaceRoles(state,staff.id),['Director']);
assert.deepEqual(operationalRoles(state,staff,'staff-account',true),['Teacher','Director']);
assert.deepEqual(operationalRoles(state,staff,'unrelated-account',true),['Teacher']);
assert.deepEqual(operationalRoles(state,owner,'unrelated-account',false),[]);
assert.deepEqual(operationalRoles(state,owner,'owner-account',false),['Teacher']);
assert.deepEqual(operationalRoles(state,{...staff,status:'Revoked'},'staff-account',true),[]);

const {configuration} = schoolAdminWorkspace({configuration:state}, owner.email);
assert.equal(configuration.members[0].role,'School Admin');
assert.ok(memberHasRole(configuration.members[0],'Teacher'));
assert.deepEqual(configuration.members[1].additionalRoles,['Director']);
assert.equal(Object.hasOwn(configuration,'roleAssignments'),false);

const draft = structuredClone(configuration);
draft.members[0].role = 'Director';
draft.members[1].additionalRoles = ['Teacher','Director'];
draft.roleAssignments = [];
const saved = schoolAdminConfiguration(state,draft,owner.email);
assert.deepEqual(saved.roleAssignments,state.roleAssignments);
assert.equal(saved.members[0].role,'School leader');
assert.equal(Object.hasOwn(saved.members[1],'additionalRoles'),false);

saved.roleAssignments = setWorkspaceRoles(saved,staff.id,'staff-account',[],updatedAt);
assert.deepEqual(operationalRoles(saved,staff,'staff-account',true),['Teacher']);
assert.deepEqual(operationalRoles(saved,owner,'owner-account',false),['Teacher']);
console.log('PASS: legacy access, explicit owner roles, verified account binding, safe setup saves, and revocation.');
