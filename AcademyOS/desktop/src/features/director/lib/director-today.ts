export type DailyAttendance = {present: number; late: number; absent: number; excused: number};
type ClassRecord = {classId: string};
type TeacherRecord = ClassRecord & {teacherId: string};
export type DirectorPeriod = TeacherRecord & {
  id: string; coverTeacherId: string | null; subject: string; startsAt: string; endsAt: string; room: string;
  register: 'draft' | 'finalized' | null; onTime: boolean; counts: DailyAttendance;
};
export type DirectorRecords = {
  periods: DirectorPeriod[];
  attendance: (ClassRecord & DailyAttendance)[];
  homework: (TeacherRecord & {published: number; due: number; graded: number})[];
  marks: (TeacherRecord & {open: number; due: number; overdue: number; submitted: number})[];
};
export type DirectorDay = DirectorRecords & {
  date: string; time: string; schoolStudents: number;
  campuses: {id: string; name: string}[];
  classes: Record<string,{name: string; campusId: string | null; students: number}>;
  teachers: Record<string,string>;
  holidays: {id: string; name: string; date: string}[];
};
export type DirectorAbsences = {className: string; students: {id: string; name: string; admissionNo: string}[]};

export const emptyAttendance = (): DailyAttendance => ({present:0,late:0,absent:0,excused:0});
export function addAttendance(total: DailyAttendance, entry: DailyAttendance) {
  total.present += entry.present;
  total.late += entry.late;
  total.absent += entry.absent;
  total.excused += entry.excused;
  return total;
}

export function directorCampusAttendance(day: DirectorDay, campusId: string) {
  const attendance = day.attendance.filter(record=>!campusId || day.classes[record.classId]?.campusId===campusId)
    .reduce(addAttendance,emptyAttendance());
  const students = campusId ? Object.values(day.classes).filter(cls=>cls.campusId===campusId)
    .reduce((sum,cls)=>sum+cls.students,0) : day.schoolStudents;
  return {attendance,students};
}

export function directorCampus(day: DirectorDay, campusId: string) {
  const matches = (record: ClassRecord) => !campusId || day.classes[record.classId]?.campusId === campusId;
  const periods = day.periods.filter(matches);
  const live = periods.filter(period => period.startsAt <= day.time && period.endsAt > day.time);
  const late = periods.filter(period => period.endsAt <= day.time && period.register !== 'finalized');
  const homework = day.homework.filter(matches);
  const marks = day.marks.filter(matches);
  const teachers = new Map<string,{
    periods: number; finalized: number; onTime: number; cover: number; homework: number; graded: number;
    marksOpen: number; marksSubmitted: number;
  }>();
  function teacher(id: string) {
    const previous = teachers.get(id);
    if (previous) return previous;
    const record = {periods:0,finalized:0,onTime:0,cover:0,homework:0,graded:0,marksOpen:0,marksSubmitted:0};
    teachers.set(id,record);
    return record;
  }
  for (const period of periods) {
    const record = teacher(period.coverTeacherId ?? period.teacherId);
    record.periods++;
    if (period.coverTeacherId) record.cover++;
    if (period.register === 'finalized') record.finalized++;
    if (period.onTime) record.onTime++;
  }
  for (const row of homework) {
    teacher(row.teacherId).homework += row.published;
    teacher(row.teacherId).graded += row.graded;
  }
  for (const row of marks) {
    teacher(row.teacherId).marksOpen += row.open;
    teacher(row.teacherId).marksSubmitted += row.submitted;
  }
  return {
    periods,live,late,...directorCampusAttendance(day,campusId),
    cover:periods.filter(period=>period.coverTeacherId).length,
    homework:homework.reduce((total,row)=>({published:total.published+row.published,due:total.due+row.due,graded:total.graded+row.graded}),{published:0,due:0,graded:0}),
    marks:marks.reduce((total,row)=>({open:total.open+row.open,due:total.due+row.due,overdue:total.overdue+row.overdue,
      submitted:total.submitted+row.submitted}),{open:0,due:0,overdue:0,submitted:0}),
    teachers:[...teachers].map(([id,activity])=>({id,name:day.teachers[id] ?? 'Former staff member',...activity}))
      .sort((a,b)=>a.name.localeCompare(b.name)),
  };
}
