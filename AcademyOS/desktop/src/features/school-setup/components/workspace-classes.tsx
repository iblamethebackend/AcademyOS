'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {useState,type FormEvent} from 'react';
import './workspace-classes.css';
import {useSetup} from './setup-context';
import {Badge,Empty,Field,Modal,SectionTitle} from '@/shared/ui/primitives';
import {Icon} from '@/shared/ui/icons';
import {id,type SchoolClass} from '@/features/school-setup/lib/model';
import {assignableStudents,classSeats,maxClassSeats,memberName,removeClass,saveClass,schoolClassName} from '@/features/school-setup/lib/classes';

type Draft={
 id?:string;grade:string;section:string;stream:string;room:string;campusId:string;classTeacherId:string;
 subjectTeachers:{memberId:string;subject:string}[];studentIds:string[];
 seatCapacity:string;rteReservedSeats:string;rteStudentIds:string[];
};

const emptyDraft=(grade=''):Draft=>({
 grade,section:'',stream:'',room:'',campusId:'',classTeacherId:'',subjectTeachers:[],studentIds:[],
 seatCapacity:'',rteReservedSeats:'',rteStudentIds:[],
});

export function WorkspaceClasses({initialClass}:{initialClass?:string}={}){
 const {state,update,saving,storageError}=useSetup();
 const [selectedClass,setSelectedClass]=useState(initialClass);
 const classes=state.classes||[];
 const selected=classes.find(group=>group.id===selectedClass);
 const visibleClasses=selected?[selected]:classes;
 const [draft,setDraft]=useState<Draft|null>(null);
 const [error,setError]=useState('');
 const [confirmDelete,setConfirmDelete]=useState('');
 const [studentQuery,setStudentQuery]=useState('');

 function openNew(){setError('');setStudentQuery('');setDraft(emptyDraft(state.academic.grades[0]||''))}
 function openEdit(schoolClass:SchoolClass){
  setError('');
  setStudentQuery('');
  setDraft({
   id:schoolClass.id,grade:schoolClass.grade,section:schoolClass.section,stream:schoolClass.stream||'',room:schoolClass.room||'',
   campusId:schoolClass.campusId||'',classTeacherId:schoolClass.classTeacherId||'',
   subjectTeachers:(schoolClass.subjectTeachers||[]).map(teacher=>({...teacher})),studentIds:[...(schoolClass.studentIds||[])],
   seatCapacity:String(schoolClass.seatCapacity??''),rteReservedSeats:String(schoolClass.rteReservedSeats??''),
   rteStudentIds:[...(schoolClass.rteStudentIds??[])],
  });
 }

 function save(event:FormEvent){
  event.preventDefault();
  if(!draft||saving||storageError)return;
  const schoolClass:SchoolClass={
   id:draft.id||id(),grade:draft.grade,section:draft.section,stream:draft.stream,room:draft.room,
   campusId:draft.campusId||undefined,classTeacherId:draft.classTeacherId||undefined,
   subjectTeachers:draft.subjectTeachers.filter(teacher=>teacher.memberId&&teacher.subject.trim()),studentIds:draft.studentIds,
   seatCapacity:draft.seatCapacity===''?undefined:Number(draft.seatCapacity),
   rteReservedSeats:draft.rteReservedSeats===''?undefined:Number(draft.rteReservedSeats),
   rteStudentIds:draft.rteStudentIds.length?draft.rteStudentIds:undefined,
  };
  try{saveClass(state,schoolClass)}catch(e){setError((e as Error).message);return}
  update(s=>saveClass(s,schoolClass),`Class ${schoolClassName(schoolClass)} saved.`,false);
  setDraft(null);
 }

 function remove(classId:string,name:string){
  if(confirmDelete!==classId){setConfirmDelete(classId);return}
  update(s=>removeClass(s,classId),`Class ${name} removed. Its students are unassigned again.`,false);
  setConfirmDelete('');
 }

 const candidates=draft?assignableStudents(state,draft.id).filter(student=>(student.name+' '+student.admissionNo+' '+student.grade).toLowerCase().includes(studentQuery.toLowerCase())):[];
 const placedElsewhere=draft?state.students.length-candidates.length-(draft.id?(state.classes?.find(c=>c.id===draft.id)?.studentIds.length||0):0):0;

 return <section className="wc-section" id="school-classes">
  <SectionTitle title="Classes & rosters" description="Group your students into classes and assign the teachers who lead them. A student can belong to one class at a time.">
   <button type="button" className="button primary" onClick={openNew} disabled={saving||storageError}><Icon name="plus" size={16}/>New class</button>
  </SectionTitle>
  {selected&&<button type="button" className="text-button" onClick={()=>setSelectedClass(undefined)}>Show all classes</button>}
  {visibleClasses.length?<div className="wc-grid">{visibleClasses.map(schoolClass=>{
   const teacherName=memberName(state,schoolClass.classTeacherId);
   const campus=state.campuses.find(item=>item.id===schoolClass.campusId);
   const seats=classSeats(schoolClass);
   return <article className="wc-card" key={schoolClass.id}>
    <div className="wc-card-head"><h3>{schoolClassName(schoolClass)}</h3><Badge>{schoolClass.studentIds.length} {schoolClass.studentIds.length===1?'student':'students'}</Badge></div>
    <dl className="wc-meta">
     <div><dt>Class teacher</dt><dd>{teacherName||'Not assigned'}</dd></div>
     {campus&&<div><dt>Campus</dt><dd>{campus.name}</dd></div>}
     {seats.capacity!==null&&<div><dt>Admission seats</dt><dd>{seats.full?'Full':seats.available+' available'} · {seats.capacity} total</dd></div>}
     {seats.rteReserved>0&&<div><dt>RTE seats</dt><dd>{seats.rteAvailable} of {seats.rteReserved} available</dd></div>}
     {schoolClass.room&&<div><dt>Room</dt><dd>{schoolClass.room}</dd></div>}
     {!!schoolClass.subjectTeachers?.length&&<div><dt>Subject teachers</dt><dd>{schoolClass.subjectTeachers.map(teacher=>`${memberName(state,teacher.memberId)} · ${teacher.subject}`).join('; ')}</dd></div>}
    </dl>
    {!!schoolClass.studentIds.length&&<p className="wc-roster">{schoolClass.studentIds.slice(0,4).map(studentId=>state.students.find(s=>s.id===studentId)?.name).filter(Boolean).join(', ')}{schoolClass.studentIds.length>4?` and ${schoolClass.studentIds.length-4} more`:''}</p>}
    <div className="wc-card-actions">
     <button type="button" className="text-button" onClick={()=>openEdit(schoolClass)}>Edit class</button>
     <button type="button" className="text-button danger-text" onClick={()=>remove(schoolClass.id,schoolClassName(schoolClass))}>{confirmDelete===schoolClass.id?'Confirm delete':'Delete'}</button>
    </div>
   </article>})}</div>
  :<Empty title="No classes yet" body="Create your first class to build a roster from your student records and assign its teachers."/>}
  {draft&&<Modal wide title={draft.id?`Edit ${schoolClassName(draft)}`:'Create a class'} onClose={()=>setDraft(null)}>
   <form onSubmit={save}><div className="modal-body">
    <div className="form-grid">
     <Field label="Grade"><select value={draft.grade} onChange={e=>setDraft({...draft,grade:e.target.value})} required>
      {!state.academic.grades.includes(draft.grade)&&draft.grade&&<option value={draft.grade}>{draft.grade}</option>}
      {state.academic.grades.map(grade=><option key={grade} value={grade}>{grade}</option>)}
     </select></Field>
     <Field label="Section" hint="For example A, B or Blue"><input value={draft.section} onChange={e=>setDraft({...draft,section:e.target.value})} required maxLength={20} placeholder="A"/></Field>
     <Field label="Room (optional)"><input value={draft.room} onChange={e=>setDraft({...draft,room:e.target.value})} maxLength={60} placeholder="Room 201"/></Field>
     <Field label="Campus (optional)"><select value={draft.campusId} onChange={e=>setDraft({...draft,campusId:e.target.value})}>
      <option value="">Any campus</option>
      {state.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
     </select></Field>
     <Field label="Stream (optional)"><input value={draft.stream} onChange={e=>setDraft({...draft,stream:e.target.value})}
      maxLength={40} placeholder="Science"/></Field>
     <Field label="Seat capacity" hint="Leave blank if your school hasn’t set a limit."><input type="number" min={0} max={maxClassSeats}
      step={1} value={draft.seatCapacity} onChange={e=>setDraft({...draft,seatCapacity:e.target.value})}/></Field>
     <Field label="Reserved RTE seats" hint="These seats are part of the total capacity."><input type="number" min={0} max={maxClassSeats}
      step={1} value={draft.rteReservedSeats} onChange={e=>setDraft({...draft,rteReservedSeats:e.target.value})}/></Field>
     <Field label="Class teacher (optional)"><select value={draft.classTeacherId} onChange={e=>setDraft({...draft,classTeacherId:e.target.value})}>
      <option value="">Not assigned yet</option>
      {state.members.map(member=><option key={member.id} value={member.id}>{member.name} · {member.role}</option>)}
     </select></Field>
    </div>
    <div>
     <span className="wc-label">Subject teachers</span>
     {draft.subjectTeachers.map((teacher,index)=><div className="wc-teacher-row" key={index}>
      <select aria-label="Subject teacher" value={teacher.memberId} onChange={e=>setDraft({...draft,subjectTeachers:draft.subjectTeachers.map((item,i)=>i===index?{...item,memberId:e.target.value}:item)})}>
       <option value="">Choose a team member</option>
       {state.members.map(member=><option key={member.id} value={member.id}>{member.name} · {member.role}</option>)}
      </select>
      <select aria-label="Subject" value={teacher.subject} onChange={e=>setDraft({...draft,subjectTeachers:draft.subjectTeachers.map((item,i)=>i===index?{...item,subject:e.target.value}:item)})}>
       <option value="">Choose a subject</option>
       {state.academic.subjects.map(subject=><option key={subject} value={subject}>{subject}</option>)}
      </select>
      <button type="button" className="text-button danger-text" onClick={()=>setDraft({...draft,subjectTeachers:draft.subjectTeachers.filter((_,i)=>i!==index)})}>Remove</button>
     </div>)}
     <button type="button" className="text-button" onClick={()=>setDraft({...draft,subjectTeachers:[...draft.subjectTeachers,{memberId:'',subject:''}]})}><Icon name="plus" size={14}/>Add a subject teacher</button>
    </div>
    <div>
     <span className="wc-label">Students · {draft.studentIds.length} selected</span>
     <GooeySearch className="wc-search" type="search" aria-label="Search students" placeholder="Search by name, admission number or grade" value={studentQuery} onChange={e=>setStudentQuery(e.target.value)}/>
     {candidates.length?<div className="wc-students">{candidates.map(student=>{
      const checked=draft.studentIds.includes(student.id);
      const rte=draft.rteStudentIds.includes(student.id);
      return <div key={student.id} className={'wc-student'+(checked?' checked':'')}>
       <label className="wc-roster-choice">
        <input type="checkbox" checked={checked} onChange={()=>setDraft({...draft,
         studentIds:checked?draft.studentIds.filter(studentId=>studentId!==student.id):[...draft.studentIds,student.id],
         rteStudentIds:checked?draft.rteStudentIds.filter(studentId=>studentId!==student.id):draft.rteStudentIds,
        })}/>
        <span><strong>{student.name}</strong><small>{student.admissionNo} · {student.grade}</small></span>
       </label>
       {checked&&(Number(draft.rteReservedSeats)>0||rte)&&<label className="wc-rte-choice">
        <input type="checkbox" checked={rte} aria-label={'RTE seat for '+student.name} onChange={()=>setDraft({...draft,
         rteStudentIds:rte?draft.rteStudentIds.filter(studentId=>studentId!==student.id):[...draft.rteStudentIds,student.id],
        })}/> RTE seat
       </label>}
      </div>})}</div>
     :<p className="muted small">{state.students.length?'No unassigned students match your search.':'There are no student records yet. Import students from People & invitations first.'}</p>}
     {placedElsewhere>0&&<p className="muted small">{placedElsewhere} {placedElsewhere===1?'student is':'students are'} already placed in another class and cannot be selected here.</p>}
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="form-actions"><span className="small muted">Changes save to the school workspace.</span><button type="submit" className="button primary" disabled={saving||storageError}>{draft.id?'Save changes':'Create class'}<Icon name="arrow" size={16}/></button></div>
   </div></form>
  </Modal>}
 </section>;
}
