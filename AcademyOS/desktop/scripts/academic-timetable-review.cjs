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
const {periodTeacherSubjects,schoolWeek,validateAttendance,validatePeriod} = require('../src/features/academics/lib/academic-timetable.ts');

const state = structuredClone(initialState);
state.members.push({id:'teacher',name:'Riya Sharma',email:'teacher@example.com',role:'Teacher',status:'Active'});
state.classes = [{id:'one',grade:'Grade 3',section:'A',classTeacherId:'teacher',subjectTeachers:[
  {memberId:'teacher',subject:'English'},
],studentIds:['s2']}];
const period = {classId:'one',teacherId:'teacher',subject:'English',date:'2026-11-25',startsAt:'09:00',endsAt:'09:40',room:' R2 '};
assert.deepEqual(validatePeriod(state,period),{...period,room:'R2'});
assert.deepEqual(periodTeacherSubjects(state,'one','teacher'),['English']);
assert.throws(()=>validatePeriod(state,{...period,subject:'Science'}),/assigned to this class and subject/);
assert.throws(()=>validatePeriod(state,{...period,classId:'other-school'}),/assigned to this class and subject/);
assert.throws(()=>validatePeriod(state,{...period,endsAt:'08:45'}),/end after it starts/);
assert.throws(()=>validatePeriod(state,{...period,date:'2026-11-28'}),/working day/);
assert.throws(()=>validatePeriod(state,{...period,date:'2026-12-24'}),/working day/);
assert.throws(()=>validatePeriod(state,{...period,date:'2027-04-01'}),/academic year/);
assert.deepEqual(schoolWeek('2026-11-29'),{from:'2026-11-23',through:'2026-11-29'});
assert.deepEqual(schoolWeek('2026-11-30'),{from:'2026-11-30',through:'2026-12-06'});

const roster = [{id:'s1'},{id:'s2'}];
const marks = [{studentId:'s1',status:'Present'},{studentId:'s2',status:'Late'}];
assert.deepEqual(validateAttendance(marks,roster,'finalized'),marks);
assert.throws(()=>validateAttendance([marks[0],marks[0]],roster,'draft'),/Check each student/);
assert.throws(()=>validateAttendance([marks[0],{studentId:'another-class',status:'Absent'}],roster,'draft'),/Check each student/);
assert.throws(()=>validateAttendance([marks[0]],roster,'draft'),/current class roster/);
assert.throws(()=>validateAttendance([marks[0],{...marks[1],status:'Unmarked'}],roster,'finalized'),/Mark every student/);
assert.equal(validateAttendance([marks[0],{...marks[1],status:'Unmarked'}],roster,'draft')[1].status,'Unmarked');
console.log('PASS: timetable assignment scope, calendar validation, and attendance roster validation.');
