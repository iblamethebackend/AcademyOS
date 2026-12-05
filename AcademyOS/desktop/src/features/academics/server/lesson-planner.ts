import 'server-only';
import {academicReply} from '@/server/tenancy/academic-scope';

export function lessonDatabaseError(error:unknown) {
  const {code,message} = (error??{}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'A topic with that name already exists for this class and subject.'},409);
  if (['22023','23514','23502'].includes(code??'')) return academicReply({error:'Check the lesson or syllabus details and try again.'},400);
  if (['PGRST202','PGRST205','42P01','42883'].includes(code??'')) {
    return academicReply({error:'Lesson planning is waiting for the school database update.'},503);
  }
  return academicReply({error:'Lesson planning could not be reached. Try again shortly.'},503);
}
