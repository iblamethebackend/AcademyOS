import type {Member,SchoolClass,State,Student} from './model';

// Classes are school-owned configuration, stored in the workspace document
// like departments and staff tasks. Each campus, grade, section and stream defines a class with
// a roster of existing student records, an optional class teacher and
// optional subject teachers drawn from the staff roster.

const text=(value:unknown,max:number,min=0):value is string=>typeof value==='string'&&value.length<=max&&value.trim().length>=min;
const key=(value:string)=>value.trim().replace(/\s+/g,' ').toLowerCase();
export const schoolClassName=(schoolClass:Pick<SchoolClass,'grade'|'section'|'stream'>)=>
 [schoolClass.grade.trim(),schoolClass.section.trim(),schoolClass.stream?.trim()].filter(Boolean).join(' ');

const classScopeKey=(schoolClass:SchoolClass)=>JSON.stringify([
 schoolClass.campusId||'',key(schoolClass.grade),key(schoolClass.section),key(schoolClass.stream||''),
]);

export const maxClassSeats = 1000;

export function classSeats(schoolClass:SchoolClass) {
 const capacity=schoolClass.seatCapacity ?? null;
 const limit=capacity ?? maxClassSeats;
 const occupied=(schoolClass.studentIds ?? []).length;
 const rteReserved=schoolClass.rteReservedSeats ?? 0;
 const rteOccupied=(schoolClass.rteStudentIds ?? []).length;
 const open=Math.max(0,limit-occupied);
 return {
  capacity,occupied,available:capacity===null?null:open,rteReserved,
  generalAvailable:Math.max(0,Math.min(open,limit-rteReserved-occupied+rteOccupied)),
  rteAvailable:Math.max(0,Math.min(open,rteReserved-rteOccupied)),
  full:open===0,
 };
}

function classSeatError(schoolClass:SchoolClass,roster:string[]) {
 const capacity=schoolClass.seatCapacity;
 const reserved=schoolClass.rteReservedSeats===undefined?0:schoolClass.rteReservedSeats;
 const rteRoster=schoolClass.rteStudentIds===undefined?[]:schoolClass.rteStudentIds;
 if(capacity!==undefined&&(!Number.isInteger(capacity)||capacity<0||capacity>maxClassSeats))
  return 'Enter a whole-number seat capacity from 0 to 1,000.';
 if(!Number.isInteger(reserved)||reserved<0||reserved>(capacity??0))
  return 'Reserved RTE seats must fit within the configured seat capacity.';
 if(!Array.isArray(rteRoster)||new Set(rteRoster).size!==rteRoster.length||rteRoster.some(id=>!roster.includes(id)))
  return 'Choose RTE seats only for students selected for this class.';
 if(rteRoster.length>reserved)
  return 'This class has more RTE students than reserved RTE seats.';
 if(roster.length-rteRoster.length>(capacity??maxClassSeats)-reserved)
  return 'This class has more general-seat students than its general seat capacity.';
}

export function validClassConfiguration(value:unknown):boolean{
 if(!value||typeof value!=='object')return false;
 const state=value as State;
 if(state.classes===undefined)return true;
 if(!Array.isArray(state.classes)||state.classes.length>200)return false;
 if(!Array.isArray(state.members)||!Array.isArray(state.students)||!Array.isArray(state.campuses))return false;
 const memberIds=new Set(state.members.map(member=>member?.id)),studentIds=new Set(state.students.map(student=>student?.id)),campusIds=new Set(state.campuses.map(campus=>campus?.id));
 const ids=new Set<string>(),names=new Set<string>(),assignedStudents=new Set<string>();
 return state.classes.every(schoolClass=>{
  if(!schoolClass||typeof schoolClass!=='object')return false;
  if(!text(schoolClass.id,64,1)||ids.has(schoolClass.id))return false;
  ids.add(schoolClass.id);
  if(!text(schoolClass.grade,40,1)||!text(schoolClass.section,20,1))return false;
  if(schoolClass.stream!==undefined&&!text(schoolClass.stream,40,1))return false;
  if(schoolClass.room!==undefined&&!text(schoolClass.room,60))return false;
  if(schoolClass.campusId!==undefined&&schoolClass.campusId!==''&&!campusIds.has(schoolClass.campusId))return false;
  const name=classScopeKey(schoolClass);
  if(names.has(name))return false;
  names.add(name);
  if(schoolClass.classTeacherId!==undefined&&schoolClass.classTeacherId!==''&&!memberIds.has(schoolClass.classTeacherId))return false;
  const roster=schoolClass.studentIds===undefined?[]:schoolClass.studentIds;
  if(!Array.isArray(roster)||roster.length>maxClassSeats||new Set(roster).size!==roster.length||classSeatError(schoolClass,roster))return false;
  for(const studentId of roster){
   if(typeof studentId!=='string'||!studentIds.has(studentId)||assignedStudents.has(studentId))return false;
   assignedStudents.add(studentId);
  }
  const teachers=schoolClass.subjectTeachers===undefined?[]:schoolClass.subjectTeachers;
  if(!Array.isArray(teachers)||teachers.length>50)return false;
  const pairs=new Set<string>();
  for(const teacher of teachers){
   if(!teacher||typeof teacher!=='object'||!memberIds.has(teacher.memberId)||!text(teacher.subject,60,1))return false;
   const pair=teacher.memberId+'|'+key(teacher.subject);
   if(pairs.has(pair))return false;
   pairs.add(pair);
  }
  return true;
 });
}

function normalise(schoolClass:SchoolClass):SchoolClass{
 return {
  ...schoolClass,
  grade:schoolClass.grade.trim().replace(/\s+/g,' '),
  section:schoolClass.section.trim().replace(/\s+/g,' '),
  stream:schoolClass.stream?.trim().replace(/\s+/g,' ')||undefined,
  room:(schoolClass.room||'').trim()||undefined,
  campusId:schoolClass.campusId||undefined,
  classTeacherId:schoolClass.classTeacherId||undefined,
  subjectTeachers:(schoolClass.subjectTeachers||[]).map(teacher=>({memberId:teacher.memberId,subject:teacher.subject.trim().replace(/\s+/g,' ')})),
  studentIds:Array.from(new Set(schoolClass.studentIds||[])),
 };
}

export function saveClass(state:State,schoolClass:SchoolClass):State{
 const saved=normalise(schoolClass);
 const classes=state.classes||[];
 if(classes.some(item=>item.id!==saved.id&&classScopeKey(item)===classScopeKey(saved)))
  throw new Error('This campus already has a class with the same grade, section and stream.');
 const seatError=classSeatError(saved,saved.studentIds);
 if(seatError)throw new Error(seatError);
 const taken=new Map<string,string>();
 for(const item of classes){if(item.id===saved.id)continue;for(const studentId of item.studentIds||[])taken.set(studentId,schoolClassName(item))}
 const conflict=saved.studentIds.find(studentId=>taken.has(studentId));
 if(conflict){const student=state.students.find(item=>item.id===conflict);throw new Error(`${student?student.name:'A selected student'} is already in ${taken.get(conflict)}. A student can only belong to one class.`)}
 const next={...state,classes:classes.some(item=>item.id===saved.id)?classes.map(item=>item.id===saved.id?saved:item):[...classes,saved]};
 if(!validClassConfiguration(next))throw new Error('Check the class details, teachers and selected students.');
 return next;
}

export function removeClass(state:State,classId:string):State{
 return {...state,classes:(state.classes||[]).filter(schoolClass=>schoolClass.id!==classId)};
}

// Students who can still be placed: not on any other class's roster.
export function assignableStudents(state:State,exceptClassId?:string):Student[]{
 const taken=new Set((state.classes||[]).filter(schoolClass=>schoolClass.id!==exceptClassId).flatMap(schoolClass=>schoolClass.studentIds||[]));
 return state.students.filter(student=>!taken.has(student.id));
}

export function rosterStudents(state:State,schoolClass:SchoolClass):Student[]{
 const byId=new Map(state.students.map(student=>[student.id,student]));
 return (schoolClass.studentIds||[]).flatMap(studentId=>{const student=byId.get(studentId);return student?[student]:[]});
}

export type MemberClass={schoolClass:SchoolClass;role:'Class teacher'|'Subject teacher';subjects:string[];students:Student[]};

export function classesForMember(state:State,memberId:string):MemberClass[]{
 return (state.classes||[]).flatMap(schoolClass=>{
  const subjects=(schoolClass.subjectTeachers||[]).filter(teacher=>teacher.memberId===memberId).map(teacher=>teacher.subject);
  const isClassTeacher=schoolClass.classTeacherId===memberId;
  if(!isClassTeacher&&!subjects.length)return [];
  return [{schoolClass,role:isClassTeacher?'Class teacher':'Subject teacher' as const,subjects,students:rosterStudents(state,schoolClass)}];
 });
}

export function memberName(state:State,memberId?:string):string{
 if(!memberId)return '';
 const member:Member|undefined=state.members.find(item=>item.id===memberId);
 return member?member.name:'';
}
