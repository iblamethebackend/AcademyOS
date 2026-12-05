import 'server-only';
import type {NextRequest} from 'next/server';
import {academicToday,shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {computerLabActions,staffLabActions,staffLabViews,teacherLabActions,type LabAction} from '@/features/labs/lib/science-labs';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {isSameOrigin} from '@/server/http/request-origin';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope,type AcademicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {staffCampuses} from '@/server/tenancy/staff';

type LabAccess = 'teacher' | 'labs' | 'school_it';
type LabKind = 'science' | 'computer';

function labError(error:unknown,kind:LabKind) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'This lab is outside your school assignments.'},403);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'That lab name or equipment code is already in use.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the lab details and try again.'},400);
  const label=kind==='computer'?'Computer-lab bookings':'Science labs';
  if (familyStorageMissing(error)) return academicReply({error:label+' will be available after the school database update.'},503);
  return academicReply({error:label+' could not be reached. Try again shortly.'},503);
}

function teacherClasses(scope:AcademicScope) {
  return (scope.state.classes ?? []).flatMap(schoolClass => {
    if (!schoolClass.campusId || (schoolClass.classTeacherId!==scope.teacherId &&
      !schoolClass.subjectTeachers?.some(teacher=>teacher.memberId===scope.teacherId))) return [];
    return [{id:schoolClass.id,name:schoolClassName(schoolClass),campusId:schoolClass.campusId,grade:schoolClass.grade}];
  });
}

export async function readLabs(request:NextRequest,access:LabAccess,kind:LabKind='science') {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId') ?? '';
  const view=params.get('view') ?? 'bookings';
  const date=params.get('date');
  const page=Number(params.get('page') ?? '0');
  const room=params.get('room');
  const query=(params.get('q') ?? '').trim();
  const classId=params.get('class');
  const campus=params.get('campus');
  const computer=kind==='computer';
  const teacher=access==='teacher';
  const teacherPractical=access==='teacher' && view==='practicals';
  const roomView=['equipment','practical_equipment','practicals'].includes(view);
  const validView=computer ? view==='bookings' || (!teacher && view==='pending')
    : (Object.hasOwn(staffLabViews,view) || view==='practical_equipment') && (!teacher || view==='bookings' || teacherPractical);
  if (!workspaceIdPattern.test(workspaceId) || !validView ||
      (computer && campus!==null && (teacher || !cleanText(campus,64))) ||
      (date!==null && (!validTaskDate(date) || date.startsWith('0000-'))) ||
      (room!==null && (!roomView || !uuid(room))) || (query && !roomView) ||
      (teacherPractical && (!room || !cleanText(classId,64))) || (view==='practical_equipment' && !room) ||
      query.length>100 || query.includes('\0') || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid lab view and date.'},400);
  try {
    const scope=await academicScope(workspaceId,access);
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    const classes=teacher?teacherClasses(scope):[];
    if (computer) {
      const {data,error}=await scope.admin.rpc('academyos_read_computer_labs',{
        p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
        p_teacher:teacher,p_campus:campus,p_view:view,p_today:today,p_date:date??today,p_page:page,
      });
      return error?labError(error,kind):academicReply({equipment:[],issues:[],practicals:[],grades:[],...data,classes,today});
    }
    const chosenClass=teacherPractical?classes.find(schoolClass=>schoolClass.id===classId):undefined;
    if (teacherPractical && !chosenClass) return academicReply({error:'Choose one of your assigned classes.'},403);
    const campuses=(access==='teacher'
      ? scope.state.campuses.filter(campus=>chosenClass?chosenClass.campusId===campus.id:classes.some(schoolClass=>schoolClass.campusId===campus.id))
      : staffCampuses(scope.state,scope.memberId!)).map(({id,name})=>({id,name}));
    const {data,error}=await scope.admin.rpc('academyos_read_labs_with_practicals',{
      p_workspace:workspaceId,p_campuses:campuses.map(campus=>campus.id),p_view:view,
      p_date:date ?? today,p_page:page,p_requester:access==='teacher'?scope.userId:null,p_room:room,p_query:query,p_grade:chosenClass?.grade ?? null,
    });
    return error?labError(error,kind):academicReply({practicals:[],...data,campuses,classes,grades:access==='labs'?scope.state.academic.grades:[],today});
  } catch (error) {
    return labError(error,kind);
  }
}

function cleanText(value:unknown,max:number) {
  if (typeof value!=='string') return undefined;
  const text=value.trim();
  return text.length>0 && text.length<=max && !/[\u0000-\u001f\u007f]/.test(text) ? text : undefined;
}

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

function count(value:unknown,min:number) {
  if (typeof value!=='string' && typeof value!=='number') return undefined;
  const digits=String(value);
  if (!/^\d{1,6}$/.test(digits)) return undefined;
  const number=Number(digits);
  return number>=min && number<=100000 ? number : undefined;
}

function revision(value:unknown,min:number) {
  if ((typeof value!=='string' && typeof value!=='number') || !/^\d{1,10}$/.test(String(value))) return undefined;
  const number=Number(value);
  return number>=min && number<2147483647 ? number : undefined;
}

const clockTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

function actionValues(action:LabAction,body:Record<string,unknown>,today:string) {
  switch (action) {
    case 'request_booking': {
      const title=cleanText(body.title,120);
      const practicalId=body.practicalId || null;
      const practicalRevision=practicalId?revision(body.practicalRevision,1):null;
      const practicalValid=practicalId===null?!!title:uuid(practicalId)&&practicalRevision!==undefined;
      const classId=cleanText(body.classId,64);
      const {roomId,date,startsAt,endsAt}=body;
      if (!practicalValid || !classId || !uuid(roomId) || !validTaskDate(date) || date<today || date>shiftSchoolDate(today,90) ||
          typeof startsAt!=='string' || !clockTime.test(startsAt) || typeof endsAt!=='string' || !clockTime.test(endsAt) || startsAt>=endsAt)
        throw new Error('Choose a class and lab, give the session a title, and enter a valid time within the next 90 days.');
      return {title,classId,roomId,date,startsAt,endsAt,practicalId,practicalRevision};
    }
    case 'save_practical': {
      const title=cleanText(body.title,120);
      const syllabus=body.syllabus===''?'':cleanText(body.syllabus,100);
      const grade=body.grade===''?'':cleanText(body.grade,40);
      const practicalRevision=revision(body.practicalRevision,0);
      const {roomId,active,equipment}=body;
      if (!title || syllabus===undefined || grade===undefined || !uuid(roomId) || practicalRevision===undefined ||
          typeof active!=='boolean' || !Array.isArray(equipment) || equipment.length>20)
        throw new Error('Enter a practical title, choose a lab, and check the practical details.');
      const used=new Set<string>();
      const kit=equipment.map(item=>{
        const equipmentId=item?.id;
        const quantity=count(item?.quantity,1);
        if (!uuid(equipmentId) || quantity===undefined || used.has(equipmentId.toLowerCase()))
          throw new Error('Choose unique equipment items and enter whole-number quantities.');
        used.add(equipmentId.toLowerCase());
        return {id:equipmentId.toLowerCase(),quantity};
      });
      return {title,syllabus,grade,roomId,active,practicalRevision,equipment:kit};
    }
    case 'add_room': {
      const name=cleanText(body.name,80),campusId=cleanText(body.campusId,64);
      if (!name || !campusId) throw new Error('Enter a lab name and choose a campus.');
      return {name,campusId};
    }
    case 'add_equipment': {
      const name=cleanText(body.name,100),code=cleanText(body.code,48);
      const {roomId}=body;
      const quantity=count(body.quantity,0),minimum=count(body.minimum,0);
      if (!name || !code || !uuid(roomId) || quantity===undefined || minimum===undefined)
        throw new Error('Enter an equipment name, code, lab and whole-number stock counts.');
      return {name,code,roomId,quantity,minimum};
    }
    case 'decline_booking': {
      const reason=cleanText(body.reason,240);
      if (!reason) throw new Error('Enter a reason for declining this booking.');
      return {reason};
    }
    case 'issue': {
      const {equipmentId,bookingId}=body;
      const quantity=count(body.quantity,1);
      if (!uuid(equipmentId) || !uuid(bookingId) || quantity===undefined)
        throw new Error('Choose equipment and an approved booking, and enter a quantity.');
      return {equipmentId,bookingId,quantity};
    }
    case 'restock': {
      const {equipmentId}=body;
      const quantity=count(body.quantity,1);
      if (!uuid(equipmentId) || quantity===undefined) throw new Error('Enter a whole-number quantity to add.');
      return {equipmentId,quantity};
    }
    case 'record_return': {
      const damaged=count(body.damaged,0);
      const damageNote=cleanText(body.damageNote,240);
      if (damaged===undefined || (damaged>0 && !damageNote)) throw new Error('Enter a whole-number damage count and describe any damage.');
      return {damaged,damageNote:damaged>0?damageNote:null};
    }
    default: return {};
  }
}

export async function writeLabs(request:NextRequest,access:LabAccess,kind:LabKind='science') {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  const teacher=access==='teacher';
  const allowed:readonly string[]=teacher?teacherLabActions:kind==='computer'?computerLabActions:staffLabActions;
  if (!uuid(workspaceId) || !uuid(id) || !allowed.includes(action))
    return academicReply({error:'Choose a valid lab action.'},400);
  try {
    const scope=await academicScope(workspaceId,access);
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    let values;
    try {
      values=actionValues(action,body,today);
      if (kind==='computer' && action==='request_booking' && body.practicalId)
        return academicReply({error:'Enter a session title for this computer-lab booking.'},400);
    } catch (error) {
      return academicReply({error:error instanceof Error?error.message:'Check the lab details.'},400);
    }
    const args={
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_today:today,p_values:values,
    };
    const {error}=kind==='computer'
      ? await scope.admin.rpc('academyos_write_computer_labs',{...args,p_teacher:teacher})
      : await scope.admin.rpc('academyos_write_labs_with_practicals',args);
    return error?labError(error,kind):academicReply({saved:true});
  } catch (error) {
    return labError(error,kind);
  }
}
