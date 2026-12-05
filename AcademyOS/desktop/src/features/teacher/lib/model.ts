// Synthetic teacher workspace data. Never reads school-owner or live student records.
export type ClassId='6a'|'7b'|'8a';
// Context for the anonymous UI preview; no account or signed-in identity is seeded.
export const teacher={subject:'Mathematics',school:'Greenfield School',campus:'Main campus',year:'2026–27'};
export const classes=[
 {id:'6a',name:'Grade 6 A',subject:'Mathematics',room:'Room 201',role:'Class teacher',tone:'sage',unit:'Fractions & decimals'},
 {id:'7b',name:'Grade 7 B',subject:'Mathematics',room:'Room 204',role:'Subject teacher',tone:'lilac',unit:'Algebraic expressions'},
 {id:'8a',name:'Grade 8 A',subject:'Mathematics',room:'Room 302',role:'Subject teacher',tone:'sand',unit:'Linear equations'},
] as const;
export const classById=(id:string)=>classes.find(item=>item.id===id);
export const teacherPages=[
 {id:'today',path:'/teacher',label:'My day',icon:'home',group:'YOUR SCHOOL DAY'},
 {id:'classes',path:'/teacher/classes',label:'My classes',icon:'people',group:'YOUR SCHOOL DAY'},
 {id:'timetable',path:'/teacher/timetable',label:'Timetable',icon:'calendar',group:'YOUR SCHOOL DAY'},
 {id:'attendance',path:'/teacher/attendance',label:'Attendance',icon:'check',group:'YOUR SCHOOL DAY'},
 {id:'lessons',path:'/teacher/lessons',label:'Lesson plans',icon:'book',group:'TEACHING & LEARNING'},
 {id:'assignments',path:'/teacher/assignments',label:'Assignments',icon:'file',group:'TEACHING & LEARNING'},
 {id:'assessments',path:'/teacher/assessments',label:'Assessments',icon:'chart',group:'TEACHING & LEARNING'},
 {id:'inbox',path:'/teacher/inbox',label:'Inbox',icon:'chat',group:'YOUR WORKSPACE'},
 {id:'work',path:'/teacher/work',label:'Tasks & leave',icon:'leaf',group:'YOUR WORKSPACE'},
] as const;
export const connectedTeacherPages = [
 ...teacherPages.map(page => page.id === 'work' ? {...page, label: 'Assigned work'}
  : page.id === 'assignments' ? {...page, label: 'Homework'}
  : page.id === 'assessments' ? {...page, label: 'Gradebook'} : page),
 {id:'school-calendar',path:'/teacher/school-calendar',label:'School calendar',icon:'calendar',group:'YOUR SCHOOL DAY'},
 {id:'messages',path:'/teacher/messages',label:'Parent messages',icon:'chat',group:'YOUR WORKSPACE'},
 {id:'ptm',path:'/teacher/ptm',label:'Parent–teacher meetings',icon:'calendar',group:'YOUR WORKSPACE'},
 {id:'my-class',path:'/teacher/my-class',label:'Class teacher desk',icon:'cap',group:'YOUR SCHOOL DAY'},
 {id:'care-alerts',path:'/teacher/care-alerts',label:'Care alerts',icon:'shield',group:'YOUR SCHOOL DAY'},
 {id:'counselling-referrals',path:'/teacher/counselling-referrals',label:'Counselling referrals',icon:'chat',group:'YOUR SCHOOL DAY'},
 {id:'facilities',path:'/teacher/facilities',label:'Maintenance',icon:'building',group:'YOUR WORKSPACE'},
 {id:'leave',path:'/teacher/leave',label:'My leave',icon:'calendar',group:'YOUR WORKSPACE'},
 {id:'payslips',path:'/teacher/payslips',label:'My payslips',icon:'file',group:'YOUR WORKSPACE'},
] as const;
export type TeacherPageId=typeof teacherPages[number]['id'];
export type ConnectedTeacherPageId=typeof connectedTeacherPages[number]['id'];
export type Student={id:string;classId:ClassId;name:string;roll:string;admission:string;guardian:string;careAlert?:string};
const names=[['Aarav Mehta','Anika Patel','Diya Rao','Ishaan Roy','Meera Shah','Kabir Sethi','Sara Khan','Vihaan Nair','Aanya Kapoor','Arjun Das','Tara Iyer','Rohan Joshi'],['Advait Rao','Siya Menon','Reyansh Jain','Myra Sen','Vivaan Gupta','Ira Thomas','Krish Bhat','Avni Reddy','Dev Sharma','Zoya Ali'],['Nisha Pillai','Aryan Verma','Rhea Bose','Neil Dutta','Kiara Singh','Dhruv Shah','Anvi Rao','Ved Sinha']];
export const students:Student[]=classes.flatMap((group,index)=>names[index].map((name,i)=>({id:group.id+'-'+(i+1),classId:group.id,name,roll:String(i+1).padStart(2,'0'),admission:'GF-'+String(index*100+i+1).padStart(3,'0'),guardian:'Parent of '+name,...(index===0&&i===2?{careAlert:'An approved care plan is on file. Contact the school nurse for classroom guidance.'}:{})})));
export const roster=(classId:string)=>students.filter(student=>student.classId===classId);
export function today(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();return ['year','month','day'].map(type=>parts.find(part=>part.type===type)!.value).join('-')}
export function addDays(date:string,count:number){const next=new Date(date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+count);return next.toISOString().slice(0,10)}
export function monday(date:string){const day=new Date(date+'T12:00:00Z').getUTCDay();return addDays(date,-((day+6)%7))}
export function dateLabel(date:string,options:Intl.DateTimeFormatOptions={day:'numeric',month:'short'}){return new Intl.DateTimeFormat('en-IN',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'))}
export function marksDateRange(opensOn:string, closesOn:string) {
 const format = (date:string) => dateLabel(date,{day:'numeric',month:'short',year:'numeric'});
 return opensOn===closesOn ? format(opensOn) : format(opensOn)+' – '+format(closesOn);
}
export type AttendanceStatus='Unmarked'|'Present'|'Absent'|'Late'|'Excused'|'Not scheduled';
export const attendanceStatuses:AttendanceStatus[]=['Unmarked','Present','Absent','Late','Excused','Not scheduled'];
export type AttendanceEntry={status:AttendanceStatus;note:string};
export type Register={classId:ClassId;date:string;period:string;entries:Record<string,AttendanceEntry>;status:'Draft'|'Finalized';correctionRequest?:string};
export const registerKey=(classId:string,date:string,period:string)=>classId+':'+date+':'+period;
export function emptyRegister(classId:ClassId,date:string,period:string):Register{return {classId,date,period,status:'Draft',entries:Object.fromEntries(roster(classId).map(student=>[student.id,{status:'Unmarked',note:''}]))}}
export function attendanceCounts(register:Register){return Object.fromEntries(attendanceStatuses.map(status=>[status,Object.values(register.entries).filter(entry=>entry.status===status).length])) as Record<AttendanceStatus,number>}
export function finalizeRegister(register:Register,online:boolean):Register{
 if(!online)throw new Error('You are offline. Keep this as a device draft and review it when connected.');
 if(attendanceCounts(register).Unmarked)throw new Error('Mark every scheduled student before finalizing this register.');
 return {...register,status:'Finalized'};
}
export type Assignment={id:string;classId:ClassId;title:string;instructions:string;due:string;status:'Draft'|'Published'|'Closed';type:'Text or file'|'In-class';maxScore:number;rubric:string;extensions?:Record<string,string>};
export type Submission={assignmentId:string;studentId:string;text:string;status:'Submitted'|'Late'|'Rework';score:string;feedback:string;released:boolean;extension?:string};
export type Lesson={id:string;classId:ClassId;title:string;unit:string;objective:string;activities:string;resource:string;date:string;status:'Draft'|'Ready'|'Taught'};
export type Mark={kind:'Score'|'Absent'|'Exempt'|'Missing';value:string;remark:string};
export type MarkSheet={classId:ClassId;title:string;max:number;status:'Draft'|'Submitted';marks:Record<string,Mark>;correctionRequest?:string};
export function validateMarks(sheet:MarkSheet){
 const missing=roster(sheet.classId).filter(student=>{const mark=sheet.marks[student.id];return !mark||mark.kind==='Missing'||(mark.kind==='Score'&&mark.value.trim()==='')});
 const invalid=roster(sheet.classId).filter(student=>{const mark=sheet.marks[student.id];return mark?.kind==='Score'&&mark.value.trim()!==''&&(!Number.isFinite(Number(mark.value))||Number(mark.value)<0||Number(mark.value)>sheet.max)});
 return {missing,invalid};
}
export function submitMarks(sheet:MarkSheet):MarkSheet{const {missing,invalid}=validateMarks(sheet);if(invalid.length)throw new Error('Scores must be between 0 and '+sheet.max+'.');if(missing.length)throw new Error('Complete '+missing.length+' missing '+(missing.length===1?'entry':'entries')+' before submitting.');return {...sheet,status:'Submitted'}}
export type Message={id:string;classId:ClassId;from:string;student:string;subject:string;body:string;time:string;unread:boolean;replies:string[]};
export type MessageDraft={id:string;classId:ClassId;subject:string;body:string};
export type LeaveRequest={id:string;type:'Casual leave'|'Sick leave'|'Personal leave';from:string;to:string;reason:string;status:'Pending review'|'Cancelled'};
export type TeacherState={version:1;referenceDate:string;registers:Record<string,Register>;assignments:Assignment[];submissions:Submission[];lessons:Lesson[];sheets:Record<ClassId,MarkSheet>;messages:Message[];drafts:MessageDraft[];leave:LeaveRequest[];completedTasks:string[];cover:'Pending'|'Accepted'|'Declined'};
export function createTeacherState(referenceDate=today()):TeacherState{
 const morning=emptyRegister('6a',referenceDate,'Morning');
 ['6a-1','6a-2','6a-4'].forEach(id=>{morning.entries[id].status='Present'});
 morning.entries['6a-3']={status:'Excused',note:'Approved leave for a family appointment.'};
 return {version:1,referenceDate,registers:{[registerKey('6a',referenceDate,'Morning')]:morning},
 assignments:[
  {id:'a1',classId:'6a',title:'Fractions in everyday life',instructions:'Find three examples of fractions at home. Draw a visual model for each and explain how equivalent fractions describe the same amount.',due:addDays(referenceDate,1),status:'Published',type:'Text or file',maxScore:10,rubric:'Understanding / 4 · Visual models / 4 · Explanation / 2'},
  {id:'a2',classId:'7b',title:'Patterns & expressions',instructions:'Write an algebraic expression for each of the five patterns discussed in class. Show your reasoning.',due:addDays(referenceDate,2),status:'Published',type:'Text or file',maxScore:20,rubric:'Method / 10 · Accuracy / 10'},
  {id:'a3',classId:'8a',title:'One equation, two approaches',instructions:'Solve each linear equation using two methods. Compare the steps in your own words.',due:addDays(referenceDate,3),status:'Draft',type:'In-class',maxScore:20,rubric:'Reasoning / 10 · Working / 10'},
 ],submissions:roster('6a').slice(0,8).map((student,index)=>({assignmentId:'a1',studentId:student.id,text:'I divided a recipe into equal portions. One half and two quarters cover the same amount. My visual model uses a rectangle split into four equal parts.',status:index===6?'Late':'Submitted',score:index<3?'8':'',feedback:index<3?'Clear visual models. Add one more explanation for your final example.':'',released:false})),
 lessons:[
  {id:'l1',classId:'6a',title:'Equivalent fractions',unit:'Fractions & decimals',objective:'Use visual models to explain why two fractions are equivalent.',activities:'Warm-up: fraction strips / 5 min\nExplore equivalent models in pairs / 20 min\nExit ticket: explain 1/2 = 2/4 / 10 min',resource:'Fraction strips and grid paper',date:referenceDate,status:'Ready'},
  {id:'l2',classId:'7b',title:'From patterns to expressions',unit:'Algebraic expressions',objective:'Translate a visual pattern into an algebraic expression.',activities:'Notice and wonder / 5 min\nMatchstick patterns / 20 min\nShare different approaches / 10 min',resource:'Pattern cards',date:referenceDate,status:'Ready'},
  {id:'l3',classId:'8a',title:'Keeping equations balanced',unit:'Linear equations',objective:'Explain why performing the same operation on both sides preserves equality.',activities:'Balance model demonstration\nPartner practice\nReflection',resource:'Balance-scale activity',date:addDays(referenceDate,1),status:'Draft'},
  {id:'l4',classId:'6a',title:'Fractions on a number line',unit:'Fractions & decimals',objective:'Locate proper and improper fractions on a number line.',activities:'Build a classroom number line\nIndependent practice',resource:'Number-line template',date:addDays(referenceDate,-2),status:'Taught'},
 ],sheets:Object.fromEntries(classes.map(group=>[group.id,{classId:group.id,title:'Term 2 · Formative assessment',max:20,status:'Draft',marks:Object.fromEntries(roster(group.id).map((student,index)=>[student.id,{kind:index===3?'Missing':'Score',value:index===3?'':String(12+index%9),remark:''}]))}])) as TeacherState['sheets'],
 messages:[
  {id:'m1',classId:'6a',from:'Kavya Mehta',student:'Aarav Mehta',subject:'A little help with fractions',body:'Good morning. Could you suggest an activity we can try at home to help Aarav practise equivalent fractions?',time:'09:10',unread:true,replies:[]},
  {id:'m2',classId:'7b',from:'Neha Jain',student:'Reyansh Jain',subject:'Parent–teacher meeting',body:'Thank you for the update. The Thursday office-hours slot works for us. We look forward to discussing Reyansh’s progress.',time:'Yesterday',unread:true,replies:[]},
  {id:'m3',classId:'6a',from:'Ritu Rao',student:'Diya Rao',subject:'Approved leave today',body:'Diya has a family appointment today. Her leave request has been approved by the school office. She will catch up on the lesson tomorrow.',time:'Yesterday',unread:false,replies:[]},
 ],drafts:[],leave:[],completedTasks:[],cover:'Pending'};
}
/** Remove the former seeded greeting without changing device drafts or replies. */
export function removeLegacyTeacherIdentity(state:TeacherState):TeacherState{
 const legacyGreeting='Good morning, Ms Menon. Could you suggest an activity we can try at home to help Aarav practise equivalent fractions?';
 const messages=state.messages.map(message=>message.id==='m1'&&message.classId==='6a'&&message.from==='Kavya Mehta'&&message.body===legacyGreeting?{...message,body:'Good morning. Could you suggest an activity we can try at home to help Aarav practise equivalent fractions?'}:message);
 return messages.some((message,index)=>message!==state.messages[index])?{...state,messages}:state;
}
export function validTeacherState(value:unknown):value is TeacherState{
 if(!value||typeof value!=='object')return false;const state=value as TeacherState;
 const known=(id:string)=>!!classById(id),text=(v:unknown)=>typeof v==='string';
 return state.version===1&&text(state.referenceDate)&&/^\d{4}-\d{2}-\d{2}$/.test(state.referenceDate)&&!!state.registers&&typeof state.registers==='object'&&!Array.isArray(state.registers)&&Object.values(state.registers).every(register=>known(register.classId)&&text(register.date)&&text(register.period)&&['Draft','Finalized'].includes(register.status)&&!!register.entries&&roster(register.classId).every(student=>!!register.entries[student.id])&&Object.entries(register.entries).every(([id,entry])=>roster(register.classId).some(student=>student.id===id)&&attendanceStatuses.includes(entry.status)&&text(entry.note)))&&Array.isArray(state.assignments)&&state.assignments.every(item=>known(item.classId)&&[item.id,item.title,item.instructions,item.due,item.rubric].every(text)&&['Draft','Published','Closed'].includes(item.status)&&['Text or file','In-class'].includes(item.type)&&Number.isFinite(item.maxScore)&&item.maxScore>0)&&Array.isArray(state.lessons)&&state.lessons.every(item=>known(item.classId)&&[item.id,item.title,item.unit,item.objective,item.activities,item.resource,item.date].every(text)&&['Draft','Ready','Taught'].includes(item.status))&&Array.isArray(state.submissions)&&state.submissions.every(item=>state.assignments.some(assignment=>assignment.id===item.assignmentId&&roster(assignment.classId).some(student=>student.id===item.studentId))&&[item.text,item.score,item.feedback].every(text)&&['Submitted','Late','Rework'].includes(item.status)&&typeof item.released==='boolean')&&!!state.sheets&&classes.every(group=>{const sheet=state.sheets[group.id];return sheet?.classId===group.id&&text(sheet.title)&&sheet.max>0&&['Draft','Submitted'].includes(sheet.status)&&!!sheet.marks&&roster(group.id).every(student=>{const mark=sheet.marks[student.id];return !!mark&&['Score','Absent','Exempt','Missing'].includes(mark.kind)&&text(mark.value)&&text(mark.remark)})})&&Array.isArray(state.messages)&&state.messages.every(item=>known(item.classId)&&[item.id,item.from,item.student,item.subject,item.body,item.time].every(text)&&typeof item.unread==='boolean'&&Array.isArray(item.replies)&&item.replies.every(text))&&Array.isArray(state.drafts)&&state.drafts.every(item=>known(item.classId)&&[item.id,item.subject,item.body].every(text))&&Array.isArray(state.leave)&&state.leave.every(item=>[item.id,item.from,item.to,item.reason].every(text)&&['Casual leave','Sick leave','Personal leave'].includes(item.type)&&['Pending review','Cancelled'].includes(item.status))&&Array.isArray(state.completedTasks)&&state.completedTasks.every(text)&&['Pending','Accepted','Declined'].includes(state.cover);
}
export const schedule=[
 {time:'08:30',end:'09:15',classes:['6a','7b','6a','8a','6a']},
 {time:'09:20',end:'10:05',classes:['7b',null,'8a','6a','7b']},
 {time:'10:25',end:'11:10',classes:[null,'6a','7b',null,'8a']},
 {time:'11:15',end:'12:00',classes:['8a','8a',null,'7b',null]},
 {time:'13:00',end:'13:45',classes:[null,'7b',null,'6a',null]},
] as const;
export const personalTasks=[{id:'t1',title:'Review fraction practice',detail:'Grade 6 A · 5 submissions need feedback',href:'/teacher/assignments',icon:'file'},{id:'t2',title:'Complete Term 2 marks',detail:'Send your draft to the coordinator',href:'/teacher/assessments',icon:'chart'},{id:'t3',title:'Prepare next week’s lessons',detail:'Mathematics · planning time',href:'/teacher/lessons',icon:'book'}];
