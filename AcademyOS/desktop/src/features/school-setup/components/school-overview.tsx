'use client';

import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createContext, memo, useContext, useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { dashboardStagger, dashboardTransition } from '@/shared/lib/motion';
import { setupSteps } from '@/features/school-setup/lib/model';
import { schoolTasks } from '@/features/staff-shell/lib/staff-tasks';
import { workspaceHref } from '@/features/school-setup/lib/workspace';
import { memberHasRole } from '@/features/people/lib/workspace-roles';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { useSetup } from './setup-context';
import { ContextPanel, WorkspaceTabs } from '@/shared/ui/application-shell';
import { AppEmpty, AppSection, DataPanel, InsetList, InsetRow, Metrics, SummaryStrip } from '@/shared/ui/workspace-data';
import { GraduationCap, History, ListChecks } from 'lucide-react';
import { AnimatedCount } from '@/shared/ui/animated-count';
import { AnimatedGroup } from '@/shared/ui/motion/animated-group';
import { InView } from '@/shared/ui/motion/in-view';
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

export function SchoolOverviewTabs({ current, hrefFor }: { current: 0 | 1 | 2; hrefFor?: (href:string)=>string }) {
  const { cloud } = useSetup();
  const available = cloud || hrefFor ? tabs.slice(0, 2) : tabs;
  return <WorkspaceTabs label={cloud || hrefFor ? 'School setup views' : 'School overview views'} panelId={overviewPanel} items={available.map((tab, index) => ({ ...tab, href:hrefFor?.(tab.href)??tab.href, current: index === current }))}/>;
}

export function SchoolOverviewPanel({ current, className, children }: { current: 0 | 1 | 2; className?: string; children: ReactNode }) {
  return <div id={overviewPanel} className={className} role="tabpanel" tabIndex={0} aria-labelledby={`${overviewPanel}-tab-${current}`}>{children}</div>;
}


export function SchoolOverview({ administration = false, hrefFor }: { administration?: boolean; hrefFor?: (href:string)=>string }) {
  const { state, cloud: connected } = useSetup();
  const preview = Boolean(hrefFor);
  const cloud = connected || preview;
  const to = (href:string) => hrefFor?.(href) ?? href;
  const metricsTitle = useId();
  const emailConfirmed = useContext(OwnerEmailStatus);
  const [campusId, setCampusId] = useState('');
  const [firstSummary] = useState(() =>
    !preview && !administration && (typeof document === 'undefined' || document.documentElement.dataset.workspaceSummaryEntered !== 'true')
  );
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!administration&&!preview) document.documentElement.dataset.workspaceSummaryEntered = 'true';
  }, [administration,preview]);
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
  const invited = state.members.filter(member => member.status === 'Invited').length;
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
  const openGaps = gaps.some(gap => gap.value > 0);

  return <SchoolOverviewPanel current={administration ? 1 : 0} className={administration ? 'app-page-columns' : 'app-page-columns summary-layout'}>
      <div className="app-data-stack">
        {administration ? <>
          <Metrics entries={[
            { label: 'Campuses', value: number.format(state.campuses.length), note: state.campuses.length ? state.campuses.map(item => item.name).slice(0, 2).join(', ') + (state.campuses.length > 2 ? ` +${state.campuses.length - 2} more` : '') : 'Add your first campus', href: '/workspace/campuses' },
            { label: 'Departments', value: number.format(state.departments?.length ?? 0), note: state.departments?.length ? 'Teams with their own workspace' : 'None yet · create your first team', href: '/workspace/departments' },
            { label: 'Pending invitations', value: number.format(invited), note: invited ? 'Waiting for staff to accept' : 'Every invitation has been answered', href: '/workspace/people', tone: invited ? 'warning' : undefined },
          ]}/>
          <DataPanel title="School configuration"><div className="app-activity-feed">
            {setupSteps.map(step => <Link key={step.id} href={to(workspaceHref(step.id))}><Icon name={step.icon} size={16}/><strong>{step.label}</strong><span>{state.completed.includes(step.id) ? 'Complete' : 'To review'}</span><Icon name="chevron" size={15}/></Link>)}
          </div></DataPanel>
        </> : <>
          <AnimatedGroup className="summary-first-sections" initial={firstSummary} variants={{
            container: { visible: { transition: { staggerChildren: reduced ? 0 : dashboardStagger } } },
            item: { hidden: sectionMotion.hidden, visible: { ...sectionMotion.visible, transition: dashboardTransition.slow } },
          }}>
          <section aria-labelledby={metricsTitle} className="summary-glance">
            <h2 id={metricsTitle} className="app-sr-only">School at a glance</h2>
            {state.campuses.length > 1 && <div className="app-toolbar"><select className="app-campus-filter" aria-label="Filter overview by campus" value={campus?.id || ''} onChange={event => setCampusId(event.target.value)}>
              <option value="">All campuses</option>{state.campuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></div>}
            <SummaryStrip entries={[
              { label: 'Students', value: <AnimatedCount value={students.length} fromZero={firstSummary}/>, note: grades.length ? `Across ${grades.length} ${grades.length === 1 ? 'grade' : 'grades'}` : 'No enrollment yet', href: to('/workspace/people?view=students') },
              { label: 'Active staff', value: <AnimatedCount value={active.length} fromZero={firstSummary}/>, note: `${number.format(invited)} ${invited === 1 ? 'invitation' : 'invitations'} pending`, href: to('/workspace/people') },
              { label: 'Classes', value: <AnimatedCount value={(state.classes || []).filter(group => !campus || group.campusId === campus.id).length} fromZero={firstSummary}/>, note: campus ? campus.name : 'All campuses', href: to('/workspace/people#school-classes') },
            ]}/>
          </section>
          {cloud ? <AppSection variant="plain" title="Needs attention" description={openGaps ? 'Assignments still incomplete across the school.' : 'Every teacher and class is assigned.'}
            actions={<Link className="summary-ghost-link" href={to('/workspace/people#school-classes')}>Review assignments <Icon name="arrow" size={14}/></Link>}>
            <InsetList label="Assignment gaps">{gaps.map(gap => <InsetRow key={gap.label} title={gap.label} href={to('/workspace/people#school-classes')}
              value={<span className="summary-gap-value" data-open={gap.value > 0 || undefined}>{number.format(gap.value)}</span>}/>)}</InsetList>
          </AppSection> : <AppSection variant="plain" title="Staff workload" actions={<Link className="summary-ghost-link" href={to('/workspace/staff-activity')}>View tasks <Icon name="arrow" size={14}/></Link>}>
            <div className="summary-workload">
              <dl className="app-workload">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd><AnimatedCount value={item.value} fromZero={firstSummary}/></dd></div>)}</dl>
              <div className="summary-workload-track" data-enter={firstSummary} aria-hidden="true">
                {status.filter(item => item.value > 0).map(item => <span key={item.id} data-state={item.id} style={{ flexGrow: item.value }}/>)}
              </div>
            </div>
          </AppSection>}
          </AnimatedGroup>
          <InView className="summary-in-view" enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
          <div className="summary-pair">
            <AppSection variant="plain" title="Enrollment by grade" description={grades.length ? `${number.format(students.length)} students${campus ? ' at ' + campus.name : ''}` : undefined}>
              {grades.length ? <ul className="app-bar-chart" aria-label="Students by grade">{grades.map(([grade, count]) => <li key={grade}><span>{grade}</span><span className="app-bar-track" aria-hidden="true"><i style={{ width: (count / maxGroup * 100) + '%' }}/></span><strong>{number.format(count)}</strong></li>)}</ul>
                : <AppEmpty icon={GraduationCap} title={campus ? 'No enrollment at this campus yet' : 'No enrollment yet'} action={<Link className="button" href={to('/workspace/people?view=students')}>Add students</Link>}>Students you add appear here, grouped by grade.</AppEmpty>}
            </AppSection>
            {cloud ? <AppSection variant="plain" title="Staff invitations" actions={<Link className="summary-ghost-link" href={to('/workspace/people')}>Manage <Icon name="arrow" size={14}/></Link>}>
              <InsetList label="Invitation status">
                <InsetRow title="Invited" detail="Waiting to accept" value={number.format(invited)}/>
                <InsetRow title="Revoked" detail="Access withdrawn" value={number.format(state.members.filter(member => member.status === 'Revoked').length)}/>
              </InsetList>
            </AppSection> : <AppSection variant="plain" title="Staff tasks by status">
              {tasks.length ? <div className="app-donut-layout">
                <div className="app-donut" aria-hidden="true" style={{ '--closed': closedShare + 'turn', '--submitted': closedShare + submittedShare + 'turn' } as CSSProperties}><strong>{number.format(tasks.length)}</strong><small>Total tasks</small></div>
                <dl className="app-chart-legend">{status.map(item => <div key={item.id}><dt><i data-state={item.id}/>{item.label}</dt><dd>{number.format(item.value)}</dd></div>)}</dl>
              </div> : <AppEmpty icon={ListChecks} title="No tasks yet" action={<Link className="button" href={to('/workspace/staff-activity')}>Assign work</Link>}>Work you assign to staff is tracked here.</AppEmpty>}
            </AppSection>}
          </div>
          </InView>
        </>}
        <InView className="summary-in-view" enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
        {administration ? <DataPanel title={cloud ? 'Recent setup changes' : 'Recent activity'}>
          {state.activity.length ? <ul className="app-activity-feed"><AnimatePresence initial={false}>
            {state.activity.slice(0, 6).map(item => (
              <ActivityRow key={item.id} text={item.text} reduced={Boolean(reduced)}/>
            ))}
          </AnimatePresence></ul>
            : <AppEmpty compact icon={History} title={cloud ? 'No setup changes yet' : 'No activity yet'}>{cloud ? 'Edits to your school profile, classes, people and settings will be listed here.' : 'Updates will appear here as people make changes to the workspace.'}</AppEmpty>}
        </DataPanel> : <AppSection variant="plain" title={cloud ? 'Recent setup changes' : 'Recent activity'}>
          {state.activity.length ? <ul className="app-activity-feed summary-activity"><AnimatePresence initial={false}>
            {state.activity.slice(0, 6).map(item => (
              <ActivityRow key={item.id} text={item.text} reduced={Boolean(reduced)}/>
            ))}
          </AnimatePresence></ul>
            : <AppEmpty compact icon={History} title={cloud ? 'No setup changes yet' : 'No activity yet'}>{cloud ? 'Edits to your school profile, classes, people and settings will be listed here.' : 'Changes people make will appear here.'}</AppEmpty>}
        </AppSection>}
        </InView>
      </div>
      <aside className={administration ? undefined : 'summary-details'} aria-label="School details and actions">
        <InView className={administration ? undefined : 'summary-in-view summary-detail-content'} enabled={firstSummary} once variants={sectionMotion} transition={dashboardTransition.base}>
        {administration ? <ContextPanel title={campus ? campus.name : 'School details'}>
          <dl>
            <div><dt>Institution</dt><dd>{state.school.name}</dd></div>
            <div><dt>Academic year</dt><dd>{state.academic.name || 'Academic year not set'}</dd></div>
            <div><dt>{campus ? 'Location' : 'Board'}</dt><dd>{campus ? campus.city || 'Location not set' : state.school.board || 'Board not set'}</dd></div>
            <div><dt>Owner email</dt><dd>{ownerEmail}</dd></div>
          </dl>
          <div className="app-context-links">
            {next && <Link href={to(workspaceHref(next.id))}>Continue school setup</Link>}
            {quickActions.map(action => <Link href={to(action.href)} key={action.href}>{action.label}</Link>)}
          </div>
        </ContextPanel> : <>
        {(next || cloud) && <section className="summary-setup" aria-label="School setup">
          <strong>{next ? 'School setup' : 'School setup complete'}</strong>
          <small>{setupProgress} of {setupSteps.length} steps complete</small>
          <progress value={setupProgress} max={setupSteps.length} aria-label="School setup progress"/>
          {next && <Link className="button primary" href={to(workspaceHref(next.id))}>Continue school setup</Link>}
        </section>}
        <AppSection variant="plain" title={campus ? campus.name : 'School details'}>
          <dl className="summary-facts">
            <div><dt>Institution</dt><dd>{state.school.name}</dd></div>
            <div><dt>Academic year</dt><dd>{state.academic.name || 'Academic year not set'}</dd></div>
            <div><dt>{campus ? 'Location' : 'Board'}</dt><dd>{campus ? campus.city || 'Location not set' : state.school.board || 'Board not set'}</dd></div>
            <div><dt>Owner email</dt><dd>{ownerEmail === 'Verified' ? <span className="summary-verified"><Icon name="check" size={14}/>Verified</span> : ownerEmail}</dd></div>
          </dl>
        </AppSection>
        <AppSection variant="plain" title="Quick actions">
          <InsetList label="Quick actions">{quickActions.map(action => <InsetRow key={action.href} href={to(action.href)} icon={<Icon name={action.icon} size={17}/>} title={action.label}/>)}</InsetList>
        </AppSection>
        </>}
        </InView>
      </aside>
  </SchoolOverviewPanel>;
}
