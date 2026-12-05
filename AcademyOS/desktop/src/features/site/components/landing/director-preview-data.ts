import type {DailyAttendance, DirectorAbsences, DirectorDay, DirectorPeriod} from '@/features/director/lib/director-today';

const classes = {
  main7: {name:'Class 7 A',campusId:'main',students:32},
  main8: {name:'Class 8 A',campusId:'main',students:30},
  north7: {name:'Class 7 B',campusId:'north',students:34},
  north8: {name:'Class 8 B',campusId:'north',students:28},
};

const attendance = {
  main7:{present:29,late:1,absent:2,excused:0},
  main8:{present:28,late:0,absent:1,excused:1},
  north7:{present:32,late:1,absent:1,excused:0},
  north8:{present:25,late:1,absent:2,excused:0},
} satisfies Record<keyof typeof classes,DailyAttendance>;

function period(id:string,classId:keyof typeof classes,teacherId:string,subject:string,room:string,startsAt:string,endsAt:string,register:DirectorPeriod['register']):DirectorPeriod {
  return {id,classId,teacherId,subject,room,startsAt,endsAt,register,coverTeacherId:null,onTime:register==='finalized',
    counts:register==='finalized'?attendance[classId]:{present:0,late:0,absent:0,excused:0}};
}

export const previewDirectorDay:DirectorDay = {
  date:'2026-11-18',time:'10:40',schoolStudents:Object.values(classes).reduce((sum,item)=>sum+item.students,0),
  campuses:[{id:'main',name:'Main campus'},{id:'north',name:'North campus'}],
  classes,
  teachers:{ma:'Anika Rao',mb:'Arjun Menon',na:'Meera Shah',nb:'Rohan Iyer'},
  periods:[
    period('p1','main7','ma','English','Room 7A','08:30','09:15','finalized'),
    period('p2','north7','na','Mathematics','Room 7B','08:30','09:15','finalized'),
    period('p3','main8','mb','Science','Science lab','09:20','10:05','finalized'),
    period('p4','north8','nb','History','Room 8B','09:20','10:05','finalized'),
    period('p5','main7','ma','English','Room 7A','09:20','10:05','draft'),
    period('p6','main8','mb','Mathematics','Room 8A','10:20','11:05','draft'),
    period('p7','north7','na','Science','Science lab','10:20','11:05',null),
    period('p8','north8','nb','History','Room 8B','11:10','11:55',null),
  ],
  attendance:Object.entries(attendance).map(([classId,counts])=>({classId,...counts})),
  homework:[
    {classId:'main7',teacherId:'ma',published:4,due:2,graded:12},
    {classId:'main8',teacherId:'mb',published:2,due:1,graded:8},
    {classId:'north7',teacherId:'na',published:3,due:1,graded:9},
  ],
  marks:[
    {classId:'main8',teacherId:'mb',open:2,due:1,overdue:1,submitted:0},
    {classId:'north7',teacherId:'na',open:1,due:1,overdue:0,submitted:1},
  ],
  holidays:[{id:'winter-break',date:'2026-12-24',name:'Winter break begins'}],
};

export async function readPreviewAbsences(period:DirectorPeriod):Promise<DirectorAbsences> {
  return {
    className:previewDirectorDay.classes[period.classId].name,
    students:Array.from({length:period.counts.absent},(_,index)=>{
      const ref = `${period.classId.toUpperCase()}-${index+1}`;
      return {id:ref,name:`Sample student ${index+1}`,admissionNo:ref};
    }),
  };
}
