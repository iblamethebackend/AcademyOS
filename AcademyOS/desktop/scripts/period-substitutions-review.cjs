const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText, filename);
};

const {eligibleCoverTeachers} = require('../src/features/front-office/lib/period-cover.ts');
const {initialState} = require('../src/features/school-setup/lib/model.ts');

const members = [
  {id:'teacher',name:'Mina',role:'Teacher',status:'Active'},
  {id:'director',name:'Nisha',role:'Director',status:'Active'},
  {id:'owner',name:'Om',role:'School Admin',status:'Active'},
  {id:'pending',name:'Priya',role:'Teacher',status:'Invited'},
  {id:'revoked',name:'Riya',role:'Teacher',status:'Revoked'},
  {id:'imported',name:'Amir',role:'Teacher',status:'Active'},
  {id:'wrong-account',name:'Arya',role:'Teacher',status:'Active'},
].map(member=>({...member,email:member.id+'@example.com'}));
const state = {...initialState,members,roleAssignments:[
  {memberId:'director',userId:'account-director',roles:['Teacher']},
  {memberId:'owner',userId:'account-owner',roles:['Teacher']},
]};
const accounts = members.filter(member=>member.id!=='imported').map(member=>({
  memberId:member.id,userId:'account-'+member.id,email:member.id==='wrong-account'?'someone@example.com':member.email,
  invited:member.id!=='owner',
}));
assert.deepEqual(eligibleCoverTeachers(state,accounts),[
  {id:'teacher',name:'Mina'},{id:'director',name:'Nisha'},{id:'owner',name:'Om'},
]);
assert.deepEqual(eligibleCoverTeachers(state,[]),[]);
assert.deepEqual(eligibleCoverTeachers(state,[{...accounts[1],userId:'old-account'}]),[]);
console.log('PASS: covers require active Teacher access and matching school account links.');
