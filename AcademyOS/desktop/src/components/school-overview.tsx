'use client';

import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createContext, memo, useContext, useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { dashboardStagger, dashboardTransition } from '@/lib/motion';
import { setupSteps } from '@/lib/model';
import { schoolTasks } from '@/lib/staff-tasks';
import { workspaceHref } from '@/lib/workspace';
import { memberHasRole } from '@/lib/workspace-roles';
import { DashIcon as Icon } from './dashboard-icons';
import { useSetup } from './setup-context';
import { ContextPanel, WorkspaceTabs } from './ui/application-shell';
import { DataPanel, Metrics } from './ui/workspace-data';
import { AnimatedCount } from './ui/animated-count';
import { AnimatedGroup } from './landing/animated-group';
import { InView } from './motion-primitives/in-view';
import './school-overview.css';

export const OwnerEmailStatus = createContext<boolean | undefined>(undefined);
const number = new Intl.NumberFormat('en-IN');
const tabs = [
  { href: '/workspace', label: 'Summary' },
  { href: '/workspace/operations', label: 'Administration' },
  { href: '/workspace/staff-activity', label: 'Staff activity' },
];
const overviewPanel = 'school-overview-panel';
const sectionMotion = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0 },
};
const sectionFade = { hidden: { opacity: 0 }, visible: { opacity: 1 } };
const ActivityRow = memo(function ActivityRow({ text, reduced }: { text: string; reduced: boolean }) {
  const variants = reduced ? sectionFade : sectionMotion;
  return <motion.li layout={reduced ? false : 'position'} initial={variants.hidden} animate={variants.visible}
    exit={{ opacity: 0 }} transition={dashboardTransition.base}>{text}</motion.li>;
});
const quickActions = [
  { href: '/workspace/school', label: 'School profile', icon: 'building' },
  { href: '/workspace/campuses', label: 'Manage school locations', icon: 'globe' },
  { href: '/signup/join', label: 'Use a school invitation', icon: 'mail' },
  { href: '/register-school', label: 'Register a school', icon: 'plus' },
];

export function SchoolOverviewTabs({ current }: { current: 0 | 1 | 2 }) {
  const { cloud } = useSetup();
  const available = cloud ? tabs.slice(0, 2) : tabs;
  return <WorkspaceTabs label={cloud ? 'School setup views' : 'School overview views'} panelId={overviewPanel} items={available.map((tab, index) => ({ ...tab, current: index === current }))}/>;
}

export function SchoolOverviewPanel({ current, className, children }: { current: 0 | 1 | 2; className?: string; children: ReactNode }) {
  return <div id={overviewPanel} className={className} role="tabpanel" tabIndex={0} aria-labelledby={`${overviewPanel}-tab-${current}`}>{children}</div>;
}


function ChartEmpty({ icon, message, href, action }: { icon: string; message: string; href: string; action: string }) {
  return <div className="summary-chart-empty">
    <span className="summary-empty-icon"><Icon name={icon} size={22}/></span>
    <p>{message}</p>
    <Link className="summary-ghost-link" href={href}>{action}<Icon name="arrow" size={14}/></Link>
  </div>;
}

export function SchoolOverview({ administration = false }: { administration?: boolean }) {
  const { state, cloud } = useSetup();
  const metricsTitle = useId();
  const emailConfirmed = useContext(OwnerEmailStatus);
  const [campusId, setCampusId] = useState('');
  const [firstSummary] = useState(() =>
    !administration && (typeof document === 'undefined' || document.documentElement.dataset.workspaceSummaryEntered !== 'true')
  );
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!administration) document.documentElement.dataset.workspaceSummaryEntered = 'true';
  }, [administration]);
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
  const setupProgress = setupSteps.filter(step => state.completed.includes(step.id)).length;
  const ownerEmail = cloud ? emailConfirmed === true ? 'Verified' : emailConfirmed === false ? 'Verification pending' : 'Signed-in account' : 'Local preview';
  const groups = new Map<string, number>();
  for (const student of students) groups.set(student.grade, (groups.get(student.grade) || 0) + 1);
  const grades = [...groups].sort(([first], [second]) => first.localeCompare(second, 'en-IN', { numeric: true }));
  const maxGroup = Math.max(1, ...groups.values());
  const closedShare = tasks.length ? status[2].value / tasks.length : 0;
  const submittedShare = tasks.length ? status[1].value / tasks.length : 0;
  const activeTeacherIds = new Set(state.members.filter(member => member.status === 'Active' && memberHasRole(member, 'Teacher')).map(member => member.id));
  const classes = state.classes ?? [];
  const assignedTeacherIds = new Set(classes.flatMap(schoolClass => [schoolClass.classTeacherId, ...(schoolClass.subjectTeachers ?? []).map(teacher => teacher.memberId)]));
  const gaps = [
    { label: 'Teachers without a class', value: [...activeTeacherIds].filter(id => !assignedTeacherIds.has(id)).length },
    { label: 'Classes without a class teacher', value: classes.filter(schoolClass => !schoolClass.classTeacherId || !activeTeacherIds.has(schoolClass.classTeacherId)).length },
    { label: 'Classes without students', value: classes.filter(schoolClass => !schoolClass.studentIds?.length).length },
  ];

  return <SchoolOverviewPanel current={administration ? 1 : 0} className={administration ? 'app-page-columns' : 'app-page-columns summary-layout'}>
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
          <AnimatedGroup className="summary-first-sections" initial={firstSummary} variants={{
            container: { visible: { transition: { staggerChildren: reduced ? 0 : dashboardStagger } } },
            item: { hidden: sectionMotion.hidden, visible: { ...sectionMotion.visible, transition: dashboardTransition.slow } },
          }}>
          <section aria-labelledby={metricsTitle}>
            <div className="app-section-title"><h2 id={metricsTitle}>School at a glance</h2>
              {state.campuses.length > 1 && <select className="app-campus-filter" aria-label="Filter overview by campus" value={campus?.id || ''} onChange={event => setCampusId(event.target.value)}>
                <option value="">All campuses</option>{state.campuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
            </div>
            <Metrics entries={[
              { label: 'Students', value: <AnimatedCount value={students.length} fromZero={firstSummary}/>, icon: 'cap' },
              { label: 'Active staff', value: <AnimatedCount value={active.length} fromZero={firstSummary}/>, icon: 'people' },
              { label: 'Classes', value: <AnimatedCount value={(state.classes || []).filter(group => !campus || group.campusId === campus.id).length} fromZero={firstSummary}/>, icon: 'book' },
            ]}/>
          </section>
          {cloud ? <DataPanel title="People and assignments" action={<Link className="summary-ghost-link" href="/workspace/people#school-classes">Review assignments <Icon name="arrow" size={14}/></Link>}>
            <dl className="app-workload">
              {gaps.map(gap => <div key={gap.label}><dt>{gap.label}</dt><dd>{number.format(gap.value)}</dd></div>)}
            </dl>
          </DataPanel> : <DataPanel title="Staff workload" action={<Link className="summary-ghost-link" href="/workspace/staff-activity">View tasks <Icon name="arrow" size={14}/></Link>}>
            <dl className="app-workload">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd><AnimatedCount value={item.value} fromZero={firstSummary}/></dd></div>)}</dl>
            <div className="summary-workload-track" data-enter={firstSummary} aria-hidden="true">
              {status.filter(item => item.value > 0).map(item => <span key={item.id} data-state={item.id} style={{ flexGrow: item.value }}/>)}
            </div>
          </DataPanel>}
          </AnimatedGroup>
          <InView className="summary-in-view" enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
          <div className="app-chart-grid">
            <DataPanel title="Enrollment by grade">
              {grades.length ? <ul className="app-bar-chart" aria-label="Students by grade">{grades.map(([grade, count]) => <li key={grade}><span>{grade}</span><span className="app-bar-track" aria-hidden="true"><i style={{ width: (count / maxGroup * 100) + '%' }}/></span><strong>{number.format(count)}</strong></li>)}</ul>
                : <ChartEmpty icon="cap" message={campus ? 'No enrollment at this campus yet' : 'No enrollment yet'} href="/workspace/people?view=students" action="Add students"/>}
            </DataPanel>
            {cloud ? <DataPanel title="Staff invitations" action={<Link className="summary-ghost-link" href="/workspace/people">Manage invitations <Icon name="arrow" size={14}/></Link>}>
              <dl className="app-workload summary-invitation-counts">
                <div><dt>Invited</dt><dd>{number.format(state.members.filter(member => member.status === 'Invited').length)}</dd></div>
                <div><dt>Revoked</dt><dd>{number.format(state.members.filter(member => member.status === 'Revoked').length)}</dd></div>
              </dl>
            </DataPanel> : <DataPanel title="Staff tasks by status">
              {tasks.length ? <div className="app-donut-layout">
                <div className="app-donut" aria-hidden="true" style={{ '--closed': closedShare + 'turn', '--submitted': closedShare + submittedShare + 'turn' } as CSSProperties}><strong>{number.format(tasks.length)}</strong><small>Total tasks</small></div>
                <dl className="app-chart-legend">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd>{number.format(item.value)}</dd></div>)}</dl>
              </div> : <ChartEmpty icon="check" message="No tasks yet" href="/workspace/staff-activity" action="Assign work"/>}
            </DataPanel>}
          </div>
          </InView>
        </>}
        <InView className="summary-in-view" enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
        <DataPanel title={cloud ? 'Recent setup changes' : 'Recent activity'}>
          {state.activity.length ? <ul className="app-activity-feed"><AnimatePresence initial={false}>
            {state.activity.slice(0, 6).map(item => (
              <ActivityRow key={item.id} text={item.text} reduced={Boolean(reduced)}/>
            ))}
          </AnimatePresence></ul>
            : <p className="app-empty-copy">{cloud ? 'New setup changes will appear here.' : administration ? 'Updates will appear here as people make changes to the workspace.' : 'No activity yet'}</p>}
        </DataPanel>
        </InView>
      </div>
      <aside className={administration ? undefined : 'summary-details'} aria-label="School details and actions">
        <InView className={administration ? undefined : 'summary-in-view summary-detail-content'} enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
        <ContextPanel title={campus ? campus.name : 'School details'}>
          <dl>
            <div><dt>Institution</dt><dd>{state.school.name}</dd></div>
            <div><dt>Academic year</dt><dd>{state.academic.name || 'Academic year not set'}</dd></div>
            <div><dt>{campus ? 'Location' : 'Board'}</dt><dd>{campus ? campus.city || 'Location not set' : !administration && state.school.board ? <span className="summary-chip">{state.school.board}</span> : state.school.board || 'Board not set'}</dd></div>
            <div><dt>Owner email</dt><dd>{!administration && ownerEmail === 'Verified' ? <span className="summary-chip summary-verified"><Icon name="check" size={14}/>Verified</span> : ownerEmail}</dd></div>
          </dl>
          {administration && <div className="app-context-links">
            {next && <Link href={workspaceHref(next.id)}>Continue school setup</Link>}
            {quickActions.map(action => <Link href={action.href} key={action.href}>{action.label}</Link>)}
          </div>}
        </ContextPanel>
        {!administration && <DataPanel title="Quick actions">
          {(next||cloud) && <div className="summary-setup">
            {next ? <Link href={workspaceHref(next.id)}>Continue school setup <Icon name="arrow" size={16}/></Link> : <strong>School setup complete</strong>}
            <progress value={setupProgress} max={setupSteps.length} aria-label="School setup progress"/>
            <small>{setupProgress} of {setupSteps.length} steps complete</small>
          </div>}
          <ul className="summary-quick-actions">{quickActions.map(action => <li key={action.href}>
            <Link href={action.href}><Icon name={action.icon} size={17}/><span>{action.label}</span><Icon name="chevron" size={15}/></Link>
          </li>)}</ul>
        </DataPanel>}
        </InView>
      </aside>
  </SchoolOverviewPanel>;
}
