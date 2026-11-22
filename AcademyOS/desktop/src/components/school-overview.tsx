'use client';

import Link from 'next/link';
import { createContext, useContext, useState, type CSSProperties } from 'react';
import { setupSteps } from '@/lib/model';
import { schoolTasks } from '@/lib/staff-tasks';
import { workspaceHref } from '@/lib/workspace';
import { DashIcon as Icon } from './dashboard-icons';
import { useSetup } from './setup-context';
import { ContextPanel, WorkspaceHeader, WorkspaceTabs } from './ui/application-shell';
import { DataPanel, Metrics } from './ui/workspace-data';
import { WorkspaceInvite } from './workspace-invite';

export const OwnerEmailStatus = createContext<boolean | undefined>(undefined);
const number = new Intl.NumberFormat('en-IN');

export function SchoolOverview({ administration = false }: { administration?: boolean }) {
  const { state, cloud } = useSetup();
  const emailConfirmed = useContext(OwnerEmailStatus);
  const [invite, setInvite] = useState(false);
  const [campusId, setCampusId] = useState('');
  const campus = state.campuses.find(item => item.id === campusId);
  const students = campus ? state.students.filter(student => campus.studentIds?.includes(student.id)) : state.students;
  const active = state.members.filter(member => member.status === 'Active' && (!campus || campus.staffIds?.includes(member.id)));
  const tasks = schoolTasks(state);
  const status = [
    { id: 'assigned', label: 'Assigned', value: tasks.filter(task => task.status === 'Assigned').length },
    { id: 'submitted', label: 'Awaiting review', value: tasks.filter(task => task.status === 'Submitted').length },
    { id: 'completed', label: 'Completed', value: tasks.filter(task => task.status === 'Completed').length },
  ];
  const next = setupSteps.find(step => !state.completed.includes(step.id));
  const groups = new Map<string, number>();
  for (const student of students) groups.set(student.grade, (groups.get(student.grade) || 0) + 1);
  const grades = [...groups].sort(([first], [second]) => first.localeCompare(second, 'en-IN', { numeric: true }));
  const maxGroup = Math.max(1, ...groups.values());
  const closedShare = tasks.length ? status[2].value / tasks.length : 0;
  const submittedShare = tasks.length ? status[1].value / tasks.length : 0;

  return <>
    <WorkspaceHeader title={administration ? 'School administration' : 'School overview'}
      description={administration ? 'Manage school setup, access and workspace settings.' : 'Enrollment, staff and assigned work for your school.'}
      actions={<button type="button" className="button primary" onClick={() => setInvite(true)}><Icon name="plus" size={15}/>Invite staff</button>}/>
    <WorkspaceTabs label="School overview views" items={[
      { href: '/workspace', label: 'Summary', current: !administration },
      { href: '/workspace/operations', label: 'Administration', current: administration },
      { href: '/workspace/staff-activity', label: 'Staff activity' },
    ]}/>
    <div className="app-page-columns">
      <div className="app-data-stack">
        {administration ? <>
          <Metrics entries={[
            { label: 'Campuses', value: number.format(state.campuses.length), icon: 'building' },
            { label: 'Departments', value: number.format(state.departments?.length ?? 0), icon: 'grid' },
            { label: 'Pending invitations', value: number.format(state.members.filter(member => member.status === 'Invited').length), icon: 'mail' },
          ]}/>
          <DataPanel title="School configuration"><div className="app-activity-feed">
            {setupSteps.map(step => <Link key={step.id} href={workspaceHref(step.id)}><Icon name={step.icon} size={16}/><strong>{step.label}</strong><span>{state.completed.includes(step.id) ? 'Complete' : 'To review'}</span><Icon name="chevron" size={15}/></Link>)}
          </div></DataPanel>
        </> : <>
          <section aria-labelledby="metrics-title">
            <div className="app-section-title"><h2 id="metrics-title">School at a glance</h2>
              {state.campuses.length > 1 && <select className="app-campus-filter" aria-label="Filter overview by campus" value={campus?.id || ''} onChange={event => setCampusId(event.target.value)}>
                <option value="">All campuses</option>{state.campuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
            </div>
            <Metrics entries={[
              { label: 'Students', value: number.format(students.length), icon: 'cap', note: campus ? 'Mapped to this campus' : 'On the school roster' },
              { label: 'Active staff', value: number.format(active.length), icon: 'people', note: campus ? 'Mapped to this campus' : 'In the school directory' },
              { label: 'Classes', value: number.format((state.classes || []).filter(group => !campus || group.campusId === campus.id).length), icon: 'book', note: campus ? 'Assigned to this campus' : 'Configured across the school' },
            ]}/>
          </section>
          <section aria-labelledby="workload-title">
            <div className="app-section-title"><h2 id="workload-title">School-wide staff workload</h2><Link className="app-text-link" href="/workspace/staff-activity">View tasks <Icon name="arrow" size={13}/></Link></div>
            <dl className="app-workload">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd>{number.format(item.value)}</dd></div>)}</dl>
          </section>
          <div className="app-chart-grid">
            <DataPanel title="Enrollment by grade">
              {grades.length ? <ul className="app-bar-chart" aria-label="Students by grade">{grades.map(([grade, count]) => <li key={grade}><span>{grade}</span><span className="app-bar-track" aria-hidden="true"><i style={{ width: (count / maxGroup * 100) + '%' }}/></span><strong>{number.format(count)}</strong></li>)}</ul>
                : <p className="app-empty-copy">Student counts appear after enrollment.{campus ? ' Assign students to this campus to see its breakdown.' : ''}</p>}
            </DataPanel>
            <DataPanel title="Staff tasks by status">
              {tasks.length ? <div className="app-donut-layout">
                <div className="app-donut" aria-hidden="true" style={{ '--closed': closedShare + 'turn', '--submitted': closedShare + submittedShare + 'turn' } as CSSProperties}><strong>{number.format(tasks.length)}</strong><small>Total tasks</small></div>
                <dl className="app-chart-legend">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd>{number.format(item.value)}</dd></div>)}</dl>
              </div> : <p className="app-empty-copy">No staff tasks yet. <Link href="/workspace/staff-activity">Open staff activity</Link> to assign work.</p>}
            </DataPanel>
          </div>
        </>}
        <DataPanel title="Recent activity">
          {state.activity.length ? <ul className="app-activity-feed">{state.activity.slice(0, 6).map(item => <li key={item.id}><Icon name="clock" size={15}/><span>{item.text}</span></li>)}</ul>
            : <p className="app-empty-copy">Updates will appear here as people make changes to the workspace.</p>}
        </DataPanel>
      </div>
      <ContextPanel title={campus ? campus.name : 'School details'}>
        <dl>
          <div><dt>Institution</dt><dd>{state.school.name}</dd></div>
          <div><dt>Academic year</dt><dd>{state.academic.name || 'Academic year not set'}</dd></div>
          <div><dt>{campus ? 'Location' : 'Board'}</dt><dd>{campus ? campus.city || 'Location not set' : state.school.board || 'Board not set'}</dd></div>
          <div><dt>Owner email</dt><dd>{cloud ? emailConfirmed === true ? 'Verified' : emailConfirmed === false ? 'Verification pending' : 'Signed-in account' : 'Local preview'}</dd></div>
        </dl>
        <div className="app-context-links">
          {next && <Link href={workspaceHref(next.id)}>Continue school setup</Link>}
          <Link href="/workspace/school">School profile</Link>
          <Link href="/workspace/campuses">Manage school locations</Link>
          <Link href="/signup/join">Use a school invitation</Link>
          <Link href="/register-school">Register a school</Link>
        </div>
      </ContextPanel>
    </div>
    {invite && <WorkspaceInvite onClose={() => setInvite(false)}/>}
  </>;
}
