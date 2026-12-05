'use client';

import {useState} from 'react';
import Link from 'next/link';
import {shiftSchoolDate,type Timetable} from '@/features/academics/lib/academic-timetable';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {dateLabel} from '@/features/teacher/lib/model';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {TeacherEmpty,TeacherPanel} from './teacher-ui';
import '@/features/academics/styles/academic-loop.css';
import {AppLoading} from '@/shared/ui/workspace-data';

export function ConnectedAcademicTimetable({workspaceId,attendance=false,todayOnly=false}:{workspaceId:string;attendance?:boolean;todayOnly?:boolean}){
  const [date,setDate] = useState('');
  const params = new URLSearchParams({workspaceId});
  if (date) params.set('date',date);
  const resource = useAcademicResource<Timetable>('/api/teacher/timetable?'+params);
  const week = resource.data;
  const days = new Map<string,Timetable['periods']>();
  for (const period of week?.periods ?? []) {
    if (todayOnly && period.date!==week?.today) continue;
    const day = days.get(period.date) ?? [];
    day.push(period);
    days.set(period.date,day);
  }
  return <TeacherPanel title={todayOnly?'Today’s periods':attendance?'Choose a period':'Teaching week'} className="academic-loop-panel">
    {!todayOnly&&<div className="academic-loop-toolbar">
      <label><span>Week containing</span><input type="date" value={date||week?.today||''} onChange={event=>{
        if (validTaskDate(event.target.value)) setDate(event.target.value);
      }}/></label>
      <div className="academic-period-actions">
        <button type="button" className="button" disabled={!week} onClick={()=>week&&setDate(shiftSchoolDate(week.from,-7))}>Previous week</button>
        <button type="button" className="button" disabled={!week} onClick={()=>week&&setDate(shiftSchoolDate(week.from,7))}>Next week</button>
        {date&&<button type="button" className="text-button" onClick={()=>setDate('')}>This week</button>}
      </div>
    </div>}
    {resource.loading&&<AppLoading label="Loading your periods…"/>}
    {resource.error&&<p className="tr-error" role="alert">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {week&&!todayOnly&&<p className="academic-week-range">{dateLabel(week.from)} – {dateLabel(week.through,{day:'numeric',month:'short',year:'numeric'})}</p>}
    {week&&!days.size&&<TeacherEmpty icon="calendar" title={todayOnly?'No periods today':'No periods this week'} description="Your assigned periods will appear here when your school adds them."/>}
    {[...days].map(([day,periods])=><section className="academic-period-day" key={day}>
      <h3>{dateLabel(day,{weekday:'long',day:'numeric',month:'long'})}{day===week?.today?' · Today':''}</h3>
      <ul className="academic-period-list">{periods.map(period=><li key={period.id}>
        <span className="academic-period-time">{period.startsAt}–{period.endsAt}</span>
        <div className="academic-period-info"><strong>{period.className} · {period.subject}</strong>
          {period.cover&&<small>Covering for {period.teacherName}</small>}
          {period.room&&<small>{period.room}</small>}
        </div>
        <Link className="button" href={'/teacher/attendance?'+new URLSearchParams({period:period.id})}>
          {period.date>(week?.today??'')?'View period':'Open register'}
        </Link>
      </li>)}</ul>
    </section>)}
  </TeacherPanel>;
}
