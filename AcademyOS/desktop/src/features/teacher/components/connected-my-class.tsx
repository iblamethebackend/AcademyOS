'use client';

import { useEffect, useState } from 'react';
import { shiftSchoolDate } from '@/features/academics/lib/academic-timetable';
import type { ClassTeacherOverview, DailyClassMark } from '@/features/teacher/lib/class-teacher';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { ParentTeacherMessaging } from '@/features/communications/components/parent-teacher-messaging';
import { StudentLeaveRequests } from '@/features/academics/components/student-leave-requests';
import { ClassCertificateRequests } from './class-certificate-requests';
import type { TeacherAccount } from './teacher-context';
import { TeacherBadge, TeacherEmpty, TeacherPanel } from './teacher-ui';
import './connected-my-class.css';

const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const tone: Record<DailyClassMark['status'] | 'No mark', string> = {
  Present: 'sage', Late: 'sand', Absent: 'rose', Excused: 'lilac', 'No mark': 'neutral',
};

type ClassAssignment = TeacherAccount['classes'][number];

export function ConnectedMyClass({ account }: { account: TeacherAccount }) {
  const classes = account.classes.filter(item => item.role === 'Class teacher');
  const [classId, setClassId] = useState('');
  const selected = classes.find(item => item.id === classId) ?? classes[0];
  if (!selected) return <TeacherPanel title="Class teacher assignment">
    <TeacherEmpty icon="cap" title="No sections assigned" description="My Class appears when your school assigns you as a class teacher."/>
  </TeacherPanel>;

  return <div className="my-class">
    {classes.length > 1 && <label className="tr-field my-class-picker">
      <span>Section</span>
      <select value={selected.id} onChange={event => setClassId(event.target.value)}>
        {classes.map(item => <option key={item.id} value={item.id}>
          {[item.name, item.campus].filter(Boolean).join(' · ')}
        </option>)}
      </select>
    </label>}
    <StudentLeaveRequests key={selected.id+'-leave'} workspaceId={account.workspaceId} classId={selected.id}/>
    <ClassCertificateRequests key={selected.id+'-certificates'} workspaceId={account.workspaceId} classId={selected.id}/>
    <ParentTeacherMessaging key={selected.id+'-messages'} workspaceId={account.workspaceId} classId={selected.id}/>
    <ClassOverview key={selected.id} assignment={selected} workspaceId={account.workspaceId}/>
  </div>;
}

function ClassOverview({ assignment, workspaceId }: { assignment: ClassAssignment; workspaceId: string }) {
  const [month, setMonth] = useState('');
  return <TeacherPanel title={assignment.name} description={assignment.campus}>
    <MonthOverview key={month} classId={assignment.id} workspaceId={workspaceId} month={month} onMonthChange={setMonth}/>
  </TeacherPanel>;
}

function MonthOverview({ classId, workspaceId, month, onMonthChange }: {
  classId: string;
  workspaceId: string;
  month: string;
  onMonthChange: (month: string) => void;
}) {
  const [result, setResult] = useState<ClassTeacherOverview | { error: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ workspaceId, classId });
    if (month) query.set('month', month);
    async function load() {
      try {
        const response = await fetch('/api/teacher/my-class?' + query, { signal: controller.signal });
        const data = await response.json();
        if (!controller.signal.aborted) {
          setResult(response.ok ? data : { error: data.error || 'My Class could not be loaded.' });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ error: 'My Class could not be loaded. Check your connection and try again.' });
      }
    }
    void load();
    return () => controller.abort();
  }, [classId, workspaceId, month, attempt]);

  return <div className="tr-panel-body my-class-body">
    {!result ? <p role="status">Loading class roster and attendance…</p> : 'error' in result ? <>
      <p role="alert">{result.error}</p>
      <div className="my-class-actions">
        <button className="button" type="button" onClick={() => { setResult(undefined); setAttempt(value => value + 1); }}>Try again</button>
        {month && <button className="button" type="button" onClick={() => onMonthChange('')}>Back to this month</button>}
      </div>
    </> : <ClassRoster data={result} onMonthChange={onMonthChange}/>}
  </div>;
}

function ClassRoster({ data, onMonthChange }: { data: ClassTeacherOverview; onMonthChange: (month: string) => void }) {
  const [date, setDate] = useState(data.through);
  const [search, setSearch] = useState('');
  const currentMonth = data.today.slice(0, 7);
  const displayedMonth = data.from.slice(0, 7);
  const previousMonth = shiftSchoolDate(data.from, -1).slice(0, 7);
  const nextMonth = shiftSchoolDate(data.through, 1).slice(0, 7);
  const searchTerm = search.trim().toLowerCase();
  const rows = data.students.map(student => ({
    ...student,
    daily: student.marks.find(mark => mark.date === date)?.status ?? 'No mark' as const,
    absences: student.marks.filter(mark => mark.status === 'Absent').length,
  }));
  const counts = { 'On site': 0, Absent: 0, Excused: 0, 'No mark': 0 };
  for (const { daily } of rows) {
    counts[daily === 'Present' || daily === 'Late' ? 'On site' : daily]++;
  }
  const visible = rows.filter(student => (student.name + ' ' + student.admissionNo).toLowerCase().includes(searchTerm));

  return <>
    <div className="my-class-controls">
      <div className="my-class-month">
        <button className="button" type="button" disabled={data.from === '0001-01-01'} aria-label="Previous month"
          onClick={() => onMonthChange(previousMonth)}>
          <span aria-hidden="true">‹</span>
        </button>
        <strong>{monthLabel.format(new Date(data.from + 'T00:00:00Z'))}</strong>
        <button className="button" type="button" disabled={displayedMonth === currentMonth} aria-label="Next month"
          onClick={() => onMonthChange(nextMonth)}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <label className="tr-field">
        <span>Attendance date</span>
        <input type="date" value={date} min={data.from} max={data.through} onChange={event => {
          const selected = event.target.value;
          if (!selected) setDate(data.through);
          else if (selected >= data.from && selected <= data.through) setDate(selected);
        }}/>
      </label>
    </div>
    <dl className="my-class-counts" aria-label="Attendance summary">
      {Object.entries(counts).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    <p className="my-class-help">Daily status comes from the latest finalized mark for each student. On site includes late arrivals.</p>
    <div className="my-class-roster-heading">
      <h3>Roster <span>{rows.length}</span></h3>
      {rows.length > 0 && <label className="tr-field">
        <span>Find a student</span>
        <input type="search" placeholder="Name or admission number" value={search} onChange={event => setSearch(event.target.value)}/>
      </label>}
    </div>
    {!rows.length ? <p>No students are on this roster yet.</p> : !visible.length ? <p>No students match your search.</p> : <ul className="my-class-roster">
      {visible.map(student => <li key={student.id}>
        <details>
          <summary>
            <Icon name="chevron" size={16}/>
            <span className="my-class-name"><strong>{student.name}</strong><small>{student.admissionNo}</small></span>
            <span className="my-class-marks">
              {student.absences > 0 && <small>{student.absences} {student.absences === 1 ? 'absence' : 'absences'} this month</small>}
              <TeacherBadge tone={tone[student.daily]}>{student.daily}</TeacherBadge>
            </span>
          </summary>
          <div className="my-class-student">
            <section>
              <h4>Monthly attendance</h4>
              {student.marks.length > 0 ? <ul className="my-class-history">
                {student.marks.map(mark => <li key={mark.date}>
                  <time dateTime={mark.date}>{dayLabel.format(new Date(mark.date + 'T00:00:00Z'))}</time>
                  <TeacherBadge tone={tone[mark.status]}>{mark.status}</TeacherBadge>
                </li>)}
              </ul> : <p>No finalized marks this month.</p>}
            </section>
            <section>
              <h4>Guardian contacts</h4>
              {student.guardianEmails.length > 0 ? <ul className="my-class-contacts">
                {student.guardianEmails.map(email => <li key={email}><a href={'mailto:' + encodeURIComponent(email).replace('%40', '@')}>{email}</a></li>)}
              </ul> : <p>No active guardian contact available.</p>}
            </section>
          </div>
        </details>
      </li>)}
    </ul>}
  </>;
}
