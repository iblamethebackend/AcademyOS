import type { AttendanceMark } from './academic-timetable';
import type { Student } from './model';

export type DailyClassMark = {
  date: string;
  status: Extract<AttendanceMark, 'Present' | 'Late' | 'Absent' | 'Excused'>;
};

export type ClassTeacherStudent = Pick<Student, 'id' | 'name' | 'admissionNo'> & {
  marks: DailyClassMark[];
  guardianEmails: string[];
};

export type ClassTeacherOverview = {
  today: string;
  from: string;
  through: string;
  students: ClassTeacherStudent[];
};
