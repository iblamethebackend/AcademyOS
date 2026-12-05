'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { dashboardIndicator } from '@/shared/lib/motion';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { useSetup } from './setup-context';
import { useActivityUnread } from '@/features/people/hooks/use-activity-unread';
import { OwnerEmailStatus, SchoolOverviewTabs } from './school-overview';
import { Field, Modal } from '@/shared/ui/primitives';
import { ApplicationShell, WorkspaceHeader, type NavigationSection } from '@/shared/ui/application-shell';
import { GooeySearch, SearchTrigger } from '@/shared/ui/gooey-search';
import { WorkspaceLoadingStatus } from '@/shared/ui/workspace-loading';
import { AnimatedBackground } from '@/shared/ui/motion/animated-background';
import { departmentHref, departmentTemplate } from '@/features/school-setup/lib/department-workspaces';
import { schoolClassName } from '@/features/school-setup/lib/classes';
import { workspacePages, workspaceHref } from '@/features/school-setup/lib/workspace';
import { schoolAdminRole } from '@/features/school-setup/lib/school-admin';

const WorkspaceInvite = dynamic(() => import('@/features/people/components/workspace-invite').then(module => module.WorkspaceInvite));
const WorkspaceActivityPopup = dynamic(() => import('@/features/people/components/workspace-activity-popup').then(module => module.WorkspaceActivityPopup));
const WorkspaceProfile = dynamic(() => import('./workspace-profile').then(module => module.WorkspaceProfile));

const groups = [
  { id: 'home', label: 'School overview', icon: 'home', pages: ['overview', 'operations'] },
  { id: 'academics', label: 'Academics', icon: 'book', pages: ['academics', 'timetable'] },
  { id: 'people', label: 'People', icon: 'people', pages: ['people', 'staff-activity'] },
  { id: 'departments', label: 'Departments', icon: 'grid', pages: ['departments'] },
  { id: 'institution', label: 'Institution', icon: 'building', pages: ['school', 'campuses'] },
  { id: 'settings', label: 'Settings', icon: 'settings', pages: ['settings', 'branding'] },
];
const overviewHeaders = [
  { title: 'School overview', description: 'Enrollment, staff and assigned work for your school.' },
  { title: 'School administration', description: 'Manage school setup, access and workspace settings.' },
  { title: 'Staff activity', description: workspacePages.find(page => page.id === 'staff-activity')!.description },
];

export function WorkspaceShell({ children, ownerAccount }: { children: ReactNode; ownerAccount?: { email: string; emailConfirmed: boolean; photoUrl?: string } }) {
  const { state, ready, toast, storageError, cloud, saving, workspaceId } = useSetup();
  const path = usePathname();
  const [panel, setPanel] = useState('');
  const [query, setQuery] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [switching, setSwitching] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const lastScrolledPath = useRef<string | null>(null);
  const activityButton = useRef<HTMLButtonElement>(null);
  const profileButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const topInviteButton = useRef<HTMLButtonElement>(null);
  const inviteTrigger = useRef<HTMLButtonElement | null>(null);
  const current = path.split('/')[2] || 'overview';
  const academics = current === 'academics';
  const showToast = !!toast && !(academics && toast === 'Academic foundations saved.');
  const summary = path === '/workspace' || path === '/workspace/overview';
  const overviewTab = summary ? 0 : path === '/workspace/operations' ? 1 : path === '/workspace/staff-activity' ? 2 : undefined;
  const [tabMotion, setTabMotion] = useState({ tab: overviewTab, direction: 0 });
  if (overviewTab !== tabMotion.tab) {
    const direction = overviewTab === undefined || tabMotion.tab === undefined ? 0 : Math.sign(overviewTab - tabMotion.tab);
    setTabMotion({ tab: overviewTab, direction });
  }
  const departments = ready ? state.departments ?? [] : [];
  const selectedDepartment = current === 'departments' ? departments.find(department => departmentHref(department.id) === path) : undefined;
  const activeId = selectedDepartment ? 'department:' + selectedDepartment.id : current;
  const sections: NavigationSection[] = groups.map(group => ({
    id: group.id, label: group.label, icon: group.icon,
    links: [
      ...group.pages.filter(id => cloud ? id !== 'staff-activity' : id !== 'timetable').map(id => {
        const page = workspacePages.find(item => item.id === id)!;
        return { ...page, href: workspaceHref(id) };
      }),
      ...(!cloud && group.id === 'departments' ? departments.map(department => ({
        id: 'department:' + department.id, label: department.name, icon: departmentTemplate(department).icon, href: departmentHref(department.id),
      })) : []),
    ],
  }));
  const email = ownerAccount?.email;
  const owner = state.members.find(member => email ? member.email.toLowerCase() === email.toLowerCase() : member.role === schoolAdminRole || member.role === 'School leader');
  const name = owner?.name || email || 'School owner';
  const initials = name.split(/\s+/).filter(Boolean).map(word => word[0]).slice(0, 2).join('').toUpperCase();
  const activityScope = state.school.slug + ':' + (email || '');
  const {hasUnread,seenIds,markSeen} = useActivityUnread(activityScope, state.activity);
  const close = () => setPanel('');
  function openInvite(event: MouseEvent<HTMLButtonElement>) {
    inviteTrigger.current = event.currentTarget;
    setPanel('invite');
  }
  function openSwitcher() {
    setSchoolCode('');
    setSwitchError('');
    setPanel('workspaces');
  }

  useEffect(() => {
    if (lastScrolledPath.current === path) return;
    lastScrolledPath.current = path;
    scroll.current?.scrollTo(0, 0);
    setPanel('');
  }, [path]);

  async function switchSchool(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (switching || saving || storageError) return;
    setSwitchError('');
    setSwitching(true);
    try {
      const params = new URLSearchParams({ school: schoolCode.trim() });
      const response = await fetch('/api/account/destination?' + params, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not switch schools.');
      location.assign(result.destination);
    } catch (error) {
      setSwitchError((error as Error).message);
      setSwitching(false);
    }
  }

  const term = panel === 'search' ? query.trim().toLowerCase() : '';
  const searchEntries = [
    ...workspacePages.filter(page => cloud ? page.id !== 'staff-activity' : page.id !== 'timetable')
      .map(page => ({ label: page.label, detail: page.description, icon: page.icon, href: workspaceHref(page.id) })),
    ...(!cloud ? departments.map(department => ({ label: department.name, detail: department.description, icon: departmentTemplate(department).icon, href: departmentHref(department.id) })) : []),
    ...(ready && term ? [
      ...state.students.map(student => ({ label: student.name, detail: student.grade + ' · ' + student.admissionNo, icon: 'cap', href: '/workspace/people?view=students&record=' + encodeURIComponent(student.id) })),
      ...state.members.map(member => ({ label: member.name, detail: member.role + ' · ' + member.email, icon: 'people', href: '/workspace/people?record=' + encodeURIComponent(member.id) })),
      ...(state.classes || []).map(group => ({ label: schoolClassName(group), detail: group.room || 'Class roster', icon: 'book', href: '/workspace/people?class=' + encodeURIComponent(group.id) + '#school-classes' })),
    ] : []),
  ];
  const results = panel === 'search' ? searchEntries.filter(entry => (entry.label + ' ' + entry.detail).toLowerCase().includes(term)).slice(0, 24) : [];

  return <ApplicationShell
    className={summary ? 'owner-workspace summary-workspace' : academics ? 'owner-workspace academic-workspace' : 'owner-workspace'}
    hideBreadcrumb={summary || academics}
    label={cloud ? 'School Admin workspace' : 'Local preview · Fictional data'}
    institution={ready ? state.school.name : 'School workspace'}
    session={ready ? state.academic.name : undefined}
    sessionHref="/workspace/academics"
    activeId={activeId}
    sections={sections}
    brandHref="/workspace"
    contentId="workspace-main"
    scrollRef={scroll}
    status={storageError ? 'Changes not saved' : saving ? 'Saving…' : cloud ? 'School workspace' : 'Local preview'}
    switcher={openSwitcher}
    drawerActions={<>
      <button type="button" aria-haspopup="dialog" onClick={openInvite}><Icon name="plus" size={18}/>Invite a teammate</button>
      <button type="button" aria-haspopup="dialog" onClick={() => setPanel('help')}><Icon name="help" size={18}/>Workspace help</button>
    </>}
    search={<SearchTrigger ref={searchButton} commandKey aria-label="Search school workspace" aria-haspopup="dialog" aria-expanded={panel === 'search'} aria-controls={panel === 'search' ? 'workspace-search-panel' : undefined} onClick={() => { setQuery(''); setPanel('search'); }}>Search school workspace</SearchTrigger>}
    actions={<AnimatedBackground enableHover value={panel || undefined} transition={dashboardIndicator}>
      <button data-id="invite" ref={topInviteButton} className="app-icon-button app-optional-action" type="button" title="Invite a teammate" aria-label="Invite a teammate" aria-haspopup="dialog" aria-expanded={panel === 'invite' && inviteTrigger.current === topInviteButton.current} aria-controls={panel === 'invite' ? 'workspace-invite-panel' : undefined} onClick={openInvite}><Icon name="plus" size={18}/></button>
      <button data-id="activity" className="app-icon-button" type="button" title="Notifications" aria-label="Workspace activity" ref={activityButton} aria-haspopup="dialog" aria-expanded={panel === 'activity'} aria-controls={panel === 'activity' ? 'workspace-activity-popup' : undefined} onClick={() => setPanel(value => value === 'activity' ? '' : 'activity')}><Icon name="bell" size={18}/>{hasUnread && <i/>}</button>
      <button data-id="help" className="app-icon-button app-optional-action" type="button" title="Help" aria-label="Workspace help" aria-haspopup="dialog" onClick={() => setPanel('help')}><Icon name="help" size={18}/></button>
      <button data-id="profile" className="app-icon-button app-avatar" type="button" title="Account" aria-label="Open owner profile" aria-haspopup="dialog" aria-expanded={panel === 'profile'} aria-controls={panel === 'profile' ? 'workspace-profile-panel' : undefined} ref={profileButton} onClick={() => setPanel('profile')}>{initials}</button>
    </AnimatedBackground>}
    overlays={<>
      <div className={'toast ws-toast ' + (showToast ? 'show' : '')} role="status" aria-live="polite">{showToast && <><Icon name="check" size={17}/>{toast}</>}</div>
      {panel === 'activity' && seenIds && <WorkspaceActivityPopup key={activityScope} activity={state.activity}
        seenIds={seenIds} markSeen={markSeen} anchor={activityButton} onClose={close}/>}
      {panel === 'invite' && <WorkspaceInvite onClose={close} dialogId="workspace-invite-panel" returnFocus={inviteTrigger}
        anchor={inviteTrigger.current === topInviteButton.current ? topInviteButton : undefined}/>}
      {panel === 'profile' && <Modal className="workspace-profile-dialog workspace-floating-panel" title="Your account" eyebrow="" mobileSheet returnFocus={profileButton}
        dialogId="workspace-profile-panel" anchor={profileButton} workspaceMotion onClose={close}>
        <WorkspaceProfile name={name} email={email || owner?.email} school={state.school.name} photoUrl={ownerAccount?.photoUrl} workspaceId={workspaceId} saving={saving} onClose={close}/>
      </Modal>}
      {panel === 'search' && <Modal className="app-search-dialog workspace-search-panel workspace-floating-panel" title="Search school workspace" eyebrow="" dialogId="workspace-search-panel" returnFocus={searchButton} workspaceMotion onClose={close}>
        <div className="modal-body">
          <GooeySearch aria-label="Search workspace pages and records" placeholder="Search people, classes or pages" value={query} onChange={event => setQuery(event.target.value)}/>
          <div className="search-results" data-gooey-results>{results.map(entry => <Link key={entry.href} href={entry.href} onClick={close}><Icon name={entry.icon} size={17}/><span>{entry.label}<small>{entry.detail}</small></span><Icon name="arrow" size={14}/></Link>)}
            {!results.length && <p className="app-empty-copy" role="status">No matches. Try a name, class, or workspace page.</p>}
          </div>
        </div>
      </Modal>}
      {panel === 'workspaces' && <Modal title="School workspace" eyebrow={state.school.name} onClose={close}>
        <div className="modal-body app-switcher">
          <nav className="app-switcher-links" aria-label="Current school workspaces">
            <Link href="/workspace/operations" onClick={close}>School administration<Icon name="arrow" size={15}/></Link>
            <Link href="/workspace/campuses" onClick={close}>Campus directory<Icon name="arrow" size={15}/></Link>
            {cloud ? <Link href="/workspace/departments" onClick={close}>Manage departments<Icon name="arrow" size={15}/></Link>
              : departments.map(department => <Link key={department.id} href={departmentHref(department.id)} onClick={close}>{department.name}<Icon name="arrow" size={15}/></Link>)}
          </nav>
          {cloud && <form className="app-school-switch-form" onSubmit={switchSchool}>
            <Field label="Switch to another school"><input required value={schoolCode} onChange={event => setSchoolCode(event.target.value)} placeholder="School workspace code" autoCapitalize="none" maxLength={64}/></Field>
            {switchError && <p className="error" role="alert">{switchError}</p>}
            <button className="button primary" type="submit" disabled={!schoolCode.trim() || switching || saving || storageError}>{switching ? 'Switching…' : 'Switch school'}</button>
          </form>}
        </div>
      </Modal>}
      {panel === 'help' && <Modal title="Workspace help" eyebrow="" onClose={close}><div className="modal-body app-switcher-links">
        <Link href="/workspace/school" onClick={close}>Review school and contact details<Icon name="arrow" size={15}/></Link>
        <Link href="/workspace/academics" onClick={close}>Set up the academic year<Icon name="arrow" size={15}/></Link>
        <Link href="/workspace/people" onClick={close}>Manage invitations and enrollment<Icon name="arrow" size={15}/></Link>
        <Link href="/reset-password" onClick={close}>Recover your account<Icon name="arrow" size={15}/></Link>
      </div></Modal>}
    </>}
  >
    {storageError && <p className="ws-storage-warning" role="alert">Some changes could not be saved. Keep this page open and check the connection.</p>}
    {summary && saving && !storageError && <span className="summary-sr-only" role="status">Saving…</span>}
    {ready && overviewTab !== undefined && <>
      <WorkspaceHeader {...(cloud && summary ? {title:'School overview',description:'Students, staff and classes at a glance, plus the setup work still open.'} : overviewHeaders[overviewTab])} actions={overviewTab !== 2 &&
        <button type="button" className={summary ? 'button primary summary-invite' : 'button primary'} aria-haspopup="dialog" aria-controls={panel === 'invite' ? 'workspace-invite-panel' : undefined} onClick={openInvite}>
          <Icon name="plus" size={15}/>Invite staff
        </button>}/>
      <SchoolOverviewTabs current={overviewTab}/>
    </>}
    {ready ? <OwnerEmailStatus.Provider value={ownerAccount?.emailConfirmed}>
      {overviewTab === undefined ? children : <div key={overviewTab} className="workspace-tab-content" data-direction={tabMotion.direction}>{children}</div>}
    </OwnerEmailStatus.Provider>
      : <WorkspaceLoadingStatus/>}
  </ApplicationShell>;
}
