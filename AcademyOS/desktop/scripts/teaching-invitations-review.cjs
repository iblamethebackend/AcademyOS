const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
  }).outputText, filename);
};

const {initialState} = require('../src/features/school-setup/lib/model.ts');
const {classesForMember} = require('../src/features/school-setup/lib/classes.ts');
const {assignInvitedTeacher} = require('../src/features/people/lib/teaching-invitation.ts');

const state = structuredClone(initialState);
state.members.push({id: 'existing-teacher', name: 'Asha Rao', email: 'asha@example.com', role: 'Teacher', status: 'Active'});
state.classes = [
  {id: 'grade-3-a', grade: 'Grade 3', section: 'A', campusId: 'c1', studentIds: ['s2']},
  {id: 'grade-6-a', grade: 'Grade 6', section: 'A', campusId: 'c2', classTeacherId: 'existing-teacher', studentIds: ['s1']},
  {id: 'grade-6-b', grade: 'Grade 6', section: 'B', campusId: 'c2', studentIds: []},
];
const teacher = {id: 'new-teacher', name: 'Priya Sharma', email: 'priya@example.com', role: 'Teacher', status: 'Invited'};
const empty = {campusId: '', classTeacherOf: '', subjects: []};
const scope = {
  campusId: 'c1',
  classTeacherOf: 'grade-3-a',
  subjects: [
    {classId: 'grade-3-a', subject: 'English'},
    {classId: 'grade-6-a', subject: 'Science'},
    {classId: 'grade-6-a', subject: 'Mathematics'},
  ],
};
const original = structuredClone(state);

assert.equal(assignInvitedTeacher(state, teacher, undefined), undefined);
assert.equal(assignInvitedTeacher(state, teacher, empty), undefined);
assert.throws(() => assignInvitedTeacher(state, teacher, {...empty, subjects: [null]}), /Check the teaching assignments/);
assert.throws(() => assignInvitedTeacher(state, {...teacher, role: 'Finance'}, scope), /Teacher role/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, campusId: 'other-school'}), /campus in this school/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, classTeacherOf: 'other-class'}), /available class/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, classTeacherOf: 'grade-6-a'}), /already has a class teacher/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, subjects: [{classId: 'other-class', subject: 'Science'}]}), /class and subject from this school/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, subjects: [{classId: 'grade-3-a', subject: 'Unconfigured subject'}]}), /class and subject from this school/);
assert.throws(() => assignInvitedTeacher(state, teacher, {...scope, subjects: [scope.subjects[0], scope.subjects[0]]}), /only be added once/);

const campusOnly = assignInvitedTeacher(state, teacher, {...empty, campusId: 'c2'});
assert.deepEqual(campusOnly.campuses.map(campus => campus.staffIds), [undefined, [teacher.id]]);
assert.deepEqual(campusOnly.classes, state.classes);
const assignments = assignInvitedTeacher(state, teacher, scope);
const saved = {...state, ...assignments, members: [...state.members, teacher]};
assert.deepEqual(assignments.campuses.map(campus => campus.staffIds), [[teacher.id], [teacher.id]]);
assert.equal(assignments.classes[1].classTeacherId, 'existing-teacher');
assert.strictEqual(assignments.classes[2], state.classes[2]);
assert.deepEqual(classesForMember(saved, teacher.id).map(({schoolClass, role, subjects, students}) => [
  schoolClass.id, role, subjects, students.map(student => student.id),
]), [
  ['grade-3-a', 'Class teacher', ['English'], ['s2']],
  ['grade-6-a', 'Subject teacher', ['Science', 'Mathematics'], ['s1']],
]);
assert.deepEqual(assignInvitedTeacher(saved, teacher, scope), assignments);
assert.deepEqual(state, original);
console.log('PASS: optional scope, school boundaries, existing assignments, teacher class projection and safe retries.');
