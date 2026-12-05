'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ApplicationShell, type NavigationSection, type WorkspaceLink} from '@/shared/ui/application-shell';
import {DemoSignOut} from '@/features/account/components/demo-session-gate';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {GooeySearch, SearchTrigger} from '@/shared/ui/gooey-search';
import {Modal} from '@/shared/ui/primitives';
import {nameInitials} from '@/shared/lib/initials';

export type FamilyFrameRole = 'guardian' | 'student' | null;
type Link = Omit<WorkspaceLink, 'href'> & {target: string};

const link = (id: string, label: string, icon: string, target = 'family-' + id): Link => ({id, label, icon, target});

/** In-page sections of the family portal, grouped like a Finder sidebar. Targets are element ids rendered by FamilyPortal. */
function familyNavigation(role: FamilyFrameRole): {id: string; label: string; icon: string; links: Link[]}[] {
  const overview = link('overview', role === 'student' ? 'Today' : role === 'guardian' ? 'Home' : 'Overview', 'home');
  if (!role) return [{id: 'overview', label: 'Family portal', icon: 'home', links: [overview]}];
  const guardian = role === 'guardian';
  return [
    {id: 'day', label: 'School day', icon: 'calendar', links: [
      overview,
      link('attendance', 'Attendance', 'check'),
      link('timetable', 'Timetable', 'clock'),
      link('homework', 'Homework', 'book'),
      link('notices', 'Notices', 'megaphone'),
      link('calendar', 'Calendar', 'calendar', 'school-calendar'),
      ...(!guardian ? [link('wellbeing', 'Wellbeing check-in', 'leaf')] : []),
    ]},
    ...(guardian ? [{id: 'requests', label: 'Requests', icon: 'file', links: [
      link('leave', 'Leave', 'file'),
      link('permission-slips', 'Permission slips', 'check'),
      link('authorised-pickup', 'Authorised pickup', 'people'),
      link('messages', 'Messages', 'chat', 'parent-teacher-messages'),
      link('meetings', 'Meetings', 'calendar', 'parent-teacher-meetings'),
    ]}, {id: 'care', label: 'Care and travel', icon: 'shield', links: [
      link('counselling-summaries', 'Counselling summaries', 'chat'),
      link('ride-alerts', 'Ride alerts', 'bell'),
      link('transport', 'Transport', 'globe'),
      link('hostel-boarding', 'Hostel and boarding', 'building'),
      link('medical-visits', 'Medical room visits', 'shield'),
      link('camp-consent', 'Vaccination consent', 'check'),
      link('camp-history', 'Camp history', 'clock'),
      link('health-profile', 'Health profile', 'leaf'),
    ]}] : []),
    {id: 'records', label: 'Records', icon: 'file', links: [
      link('report-cards', 'Report cards', 'chart'),
      ...(!guardian ? [link('documents', 'My documents', 'file')] : []),
      link('library', 'Library', 'book'),
      ...(guardian ? [link('fees', 'Fees', 'coins'), link('certificates', 'Certificates', 'file')] : []),
    ]},
  ];
}

export function FamilyPortalFrame({school, student, role, account, children, preview}: {
  school: string;
  student?: string;
  role: FamilyFrameRole;
  account: {name: string; email: string};
  children: ReactNode;
  preview?: {targets:readonly string[]; actions:ReactNode};
}) {
  const [active, setActive] = useState('overview');
  const [dialog, setDialog] = useState<'search' | 'account' | null>(null);
  const [query, setQuery] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const groups = familyNavigation(role).map(group=>preview?{...group,links:group.links.filter(item=>preview.targets.includes(item.target))}:group)
    .filter(group=>group.links.length);
  const links = groups.flatMap(group => group.links);
  const targets = links.map(item => item.target).join(' ');

  // Highlight the section the reader has scrolled to, like a source list following the document.
  useEffect(() => {
    const pane = scroller.current;
    if (!pane) return;
    const ids = targets.split(' ');
    let frame = 0;
    function update() {
      frame = 0;
      const top = pane!.getBoundingClientRect().top + 96;
      let current = ids[0];
      for (const id of ids) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= top) current = id;
      }
      if (pane!.scrollTop + pane!.clientHeight >= pane!.scrollHeight - 4) {
        // At the end of the page the last visible short sections can't reach the top; keep the click target.
        return;
      }
      const match = links.find(item => item.target === current);
      if (match) setActive(match.id);
    }
    function onScroll() { if (!frame) frame = requestAnimationFrame(update); }
    pane.addEventListener('scroll', onScroll, {passive: true});
    return () => { pane.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  // links is derived from targets.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targets]);

  function navigate(item: Link) {
    setActive(item.id);
    setDialog(null);
    const element = document.getElementById(item.target);
    if (element) element.scrollIntoView({block: 'start'});
    else if (item.id === 'overview') scroller.current?.scrollTo({top: 0});
  }

  const sections: NavigationSection[] = groups.map(group => ({...group, links: group.links.map(item => ({
    id: item.id, label: item.label, icon: item.icon, href: '#' + item.target, onSelect: () => navigate(item),
  }))}));
  const results = links.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  const initials = nameInitials(account.name || account.email, {separator: /[\s@.]+/});
  const label = role === 'student' ? 'Student portal' : 'Family portal';

  return <ApplicationShell className="family-workspace" label={label} institution={school || 'Family portal'} activeId={active}
    sections={sections} brandHref={preview?'/platform/try-now':'/family'} contentId="family-main" scrollRef={scroller} hideBreadcrumb
    search={role ? <SearchTrigger commandKey aria-label="Search portal sections" aria-haspopup="dialog" onClick={() => { setQuery(''); setDialog('search'); }}>Search sections</SearchTrigger> : undefined}
    status={preview?'Sample data':student}
    actions={<button className="app-icon-button app-avatar" type="button" title="Account" aria-label="Your account" aria-haspopup="dialog" onClick={() => setDialog('account')}>{initials || '·'}</button>}
    overlays={<>
      {dialog === 'account' && <Modal title="Your account" eyebrow="" onClose={() => setDialog(null)}>
        <div className="modal-body family-account">
          {account.name && <p><strong>{account.name}</strong></p>}
          <p>{account.email}</p>
          {school && <p>{[student, school].filter(Boolean).join(' · ')}</p>}
          {preview ? preview.actions : <DemoSignOut/>}
        </div>
      </Modal>}
      {dialog === 'search' && <Modal title="Search portal sections" eyebrow="" className="app-search-dialog" onClose={() => setDialog(null)}>
        <div className="modal-body"><GooeySearch aria-label="Find a section" placeholder="Find a section" value={query} onChange={event => setQuery(event.target.value)}/>
          <div className="app-switcher-links">{results.map(item => <a key={item.id} href={'#' + item.target} onClick={event => { event.preventDefault(); navigate(item); }}>{item.label}<Icon name="arrow" size={14}/></a>)}</div>
          {!results.length && <p className="app-empty-copy" role="status">No matching sections.</p>}
        </div>
      </Modal>}
    </>}
  ><div id="family-overview" className="family-main">{children}</div></ApplicationShell>;
}
