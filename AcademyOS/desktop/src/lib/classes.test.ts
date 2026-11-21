import {describe,expect,it} from 'vitest';
import {initialState,type SchoolClass,type State} from './model';
import {assignableStudents,classesForMember,removeClass,rosterStudents,saveClass,schoolClassName,validClassConfiguration} from './classes';

const base=():State=>JSON.parse(JSON.stringify(initialState)) as State;
// initialState: members [m3 Arjun Rao], students [s1 Aarav Mehta, s2 Anika Patel], campuses [c1, c2]

const grade6a=():SchoolClass=>({id:'k1',grade:'Grade 6',section:'A',classTeacherId:'m3',studentIds:['s1','s2']});

describe('schoolClassName',()=>{
 it('joins grade and section',()=>{
  expect(schoolClassName({grade:'Grade 6',section:'A'})).toBe('Grade 6 A');
  expect(schoolClassName({grade:' Grade 6 ',section:' A '})).toBe('Grade 6 A');
 });
});

describe('validClassConfiguration',()=>{
 it('accepts states without classes and well-formed classes',()=>{
  expect(validClassConfiguration(base())).toBe(true);
  expect(validClassConfiguration({...base(),classes:[grade6a()]})).toBe(true);
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),subjectTeachers:[{memberId:'m3',subject:'Mathematics'}]}]})).toBe(true);
 });
 it('rejects malformed values',()=>{
  expect(validClassConfiguration(null)).toBe(false);
  expect(validClassConfiguration({...base(),classes:'Grade 6 A'})).toBe(false);
 });
 it('rejects duplicate ids and duplicate grade + section pairs, ignoring case and spacing',()=>{
  expect(validClassConfiguration({...base(),classes:[grade6a(),{...grade6a(),section:'B'}]})).toBe(false);
  expect(validClassConfiguration({...base(),classes:[grade6a(),{...grade6a(),id:'k2',grade:' grade  6 ',section:'a'}]})).toBe(false);
 });
 it('rejects unknown students, teachers and campuses',()=>{
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),studentIds:['ghost']}]})).toBe(false);
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),classTeacherId:'ghost'}]})).toBe(false);
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),subjectTeachers:[{memberId:'ghost',subject:'Maths'}]}]})).toBe(false);
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),campusId:'ghost'}]})).toBe(false);
 });
 it('rejects a student appearing twice, in one class or across classes',()=>{
  expect(validClassConfiguration({...base(),classes:[{...grade6a(),studentIds:['s1','s1']}]})).toBe(false);
  const second:SchoolClass={id:'k2',grade:'Grade 7',section:'B',studentIds:['s2']};
  expect(validClassConfiguration({...base(),classes:[grade6a(),second]})).toBe(false);
 });
 it('rejects duplicate member + subject pairs but allows one member to teach two subjects',()=>{
  const dup={...grade6a(),subjectTeachers:[{memberId:'m3',subject:'Maths'},{memberId:'m3',subject:' maths '}]};
  expect(validClassConfiguration({...base(),classes:[dup]})).toBe(false);
  const ok={...grade6a(),subjectTeachers:[{memberId:'m3',subject:'Maths'},{memberId:'m3',subject:'Science'}]};
  expect(validClassConfiguration({...base(),classes:[ok]})).toBe(true);
 });
});

describe('saveClass',()=>{
 it('adds a class, trimming and normalising its fields',()=>{
  const next=saveClass(base(),{id:'k1',grade:' Grade  6 ',section:' A ',room:' Room 201 ',studentIds:['s1','s1','s2']});
  expect(next.classes).toHaveLength(1);
  expect(next.classes?.[0]).toMatchObject({grade:'Grade 6',section:'A',room:'Room 201',studentIds:['s1','s2']});
 });
 it('updates an existing class instead of duplicating it',()=>{
  const state=saveClass(base(),grade6a());
  const next=saveClass(state,{...grade6a(),room:'Room 202'});
  expect(next.classes).toHaveLength(1);
  expect(next.classes?.[0].room).toBe('Room 202');
 });
 it('rejects a duplicate grade + section and a student already placed elsewhere',()=>{
  const state=saveClass(base(),grade6a());
  expect(()=>saveClass(state,{id:'k2',grade:'Grade 6',section:'a',studentIds:[]})).toThrow(/already exists/);
  expect(()=>saveClass(state,{id:'k2',grade:'Grade 7',section:'B',studentIds:['s1']})).toThrow(/already in Grade 6 A/);
 });
 it('rejects references to unknown people',()=>{
  expect(()=>saveClass(base(),{...grade6a(),classTeacherId:'ghost'})).toThrow(/Check the class details/);
 });
 it('does not mutate the original state',()=>{
  const state=base();
  saveClass(state,grade6a());
  expect(state.classes).toBeUndefined();
 });
});

describe('removeClass',()=>{
 it('removes only the chosen class and frees its students',()=>{
  const state=saveClass(base(),grade6a());
  const next=removeClass(state,'k1');
  expect(next.classes).toEqual([]);
  expect(assignableStudents(next).map(student=>student.id)).toEqual(['s1','s2']);
 });
});

describe('roster helpers',()=>{
 it('lists students not yet placed, excluding the class being edited',()=>{
  const state=saveClass(base(),grade6a());
  expect(assignableStudents(state)).toEqual([]);
  expect(assignableStudents(state,'k1').map(student=>student.id)).toEqual(['s1','s2']);
 });
 it('resolves a roster in studentIds order',()=>{
  const state=saveClass(base(),{...grade6a(),studentIds:['s2','s1']});
  expect(rosterStudents(state,state.classes![0]).map(student=>student.name)).toEqual(['Anika Patel','Aarav Mehta']);
 });
 it('finds the classes a member teaches, with their role and subjects',()=>{
  const state=saveClass(base(),{...grade6a(),subjectTeachers:[{memberId:'m3',subject:'Mathematics'}]});
  const mine=classesForMember(state,'m3');
  expect(mine).toHaveLength(1);
  expect(mine[0].role).toBe('Class teacher');
  expect(mine[0].subjects).toEqual(['Mathematics']);
  expect(mine[0].students).toHaveLength(2);
  expect(classesForMember(state,'nobody')).toEqual([]);
 });
});
