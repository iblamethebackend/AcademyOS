import type {HomeworkScope} from './homework';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export const lessonPageSize = 12;
export const lessonStatuses = {draft:'Draft',ready:'Ready',taught:'Taught'} as const;
export const lessonActions = ['save_topic','set_coverage','save_plan','mark_taught','reopen_plan'] as const;
export type LessonAction = (typeof lessonActions)[number];
export type SyllabusTopic = {id:string;title:string;covered:boolean;revision:number};
export type LessonDraft = {topicId:string;title:string;date:string;objective:string;activities:string;materials:string;status:'draft'|'ready'};
export type LessonPlan = Omit<LessonDraft,'status'> & {id:string;status:keyof typeof lessonStatuses;revision:number};
export type LessonYear = {name:string;start:string;end:string};
export type LessonPlanner = {
  scopes:HomeworkScope[];
  selected:HomeworkScope|null;
  year:LessonYear|null;
  today:string;
  topics:SyllabusTopic[];
  plans:LessonPlan[];
  hasMore:boolean;
};
export type SyllabusCoverage = {teacherId:string;classId:string;teacher:string;className:string;campusId:string|null;subject:string;total:number;covered:number};

export function lessonYear(academic:LessonYear):LessonYear|null {
  return validTaskDate(academic.start) && academic.start>='0001-01-01' && validTaskDate(academic.end) && academic.end>=academic.start
    ? {name:academic.name,start:academic.start,end:academic.end}
    : null;
}

function textValue(value:unknown,min:number,max:number) {
  if (typeof value!=='string' || value.includes('\0')) return null;
  const trimmed = value.trim();
  return trimmed.length>=min && trimmed.length<=max ? trimmed : null;
}

export function readLessonDraft(value:unknown,year:LessonYear):LessonDraft|null {
  const draft = value as Partial<LessonDraft>|null;
  if (!draft || typeof draft.topicId!=='string' || !workspaceIdPattern.test(draft.topicId) ||
      !validTaskDate(draft.date) || draft.date<year.start || draft.date>year.end ||
      (draft.status!=='draft' && draft.status!=='ready')) return null;
  const title = textValue(draft.title,3,120);
  const objective = textValue(draft.objective,10,700);
  const activities = textValue(draft.activities,0,2500);
  const materials = textValue(draft.materials,0,300);
  if (!title || !objective || activities===null || materials===null) return null;
  return {topicId:draft.topicId,title,date:draft.date,objective,activities,materials,status:draft.status};
}

export function readLessonChange(action:LessonAction,input:unknown,year:LessonYear) {
  const value = input as {title?:unknown;covered?:unknown}|null;
  if (action==='save_topic') {
    const title = textValue(value?.title,1,120);
    return title?{title}:null;
  }
  if (action==='set_coverage') return typeof value?.covered==='boolean'?{covered:value.covered}:null;
  if (action==='save_plan') return readLessonDraft(input,year);
  return {};
}
