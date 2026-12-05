'use client';

import { useState, type ReactNode } from 'react';
import { ApplicationShell, type WorkspaceLink } from '@/shared/ui/application-shell';
import { DemoSignOut } from '@/features/account/components/demo-session-gate';
import { DashIcon as Icon } from '@/shared/ui/dashboard-icons';
import { GooeySearch, SearchTrigger } from '@/shared/ui/gooey-search';
import { Modal } from '@/shared/ui/primitives';
import { WorkspaceRoleSwitcher } from './workspace-role-switcher';
import { PasswordResetHelp } from '@/features/it/components/it-password-reset-requests';
import { ChangeFeedProvider } from '@/shared/hooks/change-feed-provider';
import { configChange } from '@/shared/lib/change-feed';
import {nameInitials} from '@/shared/lib/initials';

// Server-rendered parts of the staff page (school details, tasks, department summary numbers) read these tables.
const staffRefreshSources = [configChange, 'invitations', 'hr_', 'library', 'report_runs', 'admission', 'fee_', 'exam_', 'front_office_mail', 'visitor_log'];

export function StaffWorkspaceFrame({ workspaceId, school, session, name, role, children, anchors, overviewLabel = 'Overview', previewActions }: {
  workspaceId: string;
  school: string;
  session: string;
  name: string;
  role: string;
  children: ReactNode;
  anchors: WorkspaceLink[];
  overviewLabel?: string;
  previewActions?: ReactNode;
}) {
  const [active, setActive] = useState('overview');
  const [dialog, setDialog] = useState<'search' | 'account' | null>(null);
  const [query, setQuery] = useState('');
  const initials = nameInitials(name);
  function navigate(anchor: WorkspaceLink) {
    setActive(anchor.id);
    setDialog(null);
    document.getElementById(anchor.href.slice(1))?.scrollIntoView({ block: 'start' });
  }
  const links = [{ id: 'overview', label: overviewLabel, icon: 'home', href: '#staff-overview' }, ...anchors];
  const results = links.filter(link => link.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <ApplicationShell className={previewActions?'staff-workspace staff-role-preview':'staff-workspace'} label={role + ' workspace'} institution={school} session={session} activeId={active}
    status={previewActions?'Sample data':undefined} brandHref={previewActions?'/platform/try-now':'/'}
    sections={[
      { id: 'overview', label: 'Overview', icon: 'home', links: [{ ...links[0], onSelect: () => navigate(links[0]) }] },
      { id: 'work', label: 'School work', icon: 'file', links: anchors.map(anchor => ({ ...anchor, onSelect: () => navigate(anchor) })) },
    ]}
    search={<SearchTrigger commandKey aria-label="Search school pages" aria-haspopup="dialog" onClick={() => { setQuery(''); setDialog('search'); }}>Search school pages</SearchTrigger>}
    actions={<button className="app-icon-button app-avatar" type="button" title="Account" aria-label="Your account" aria-haspopup="dialog" onClick={() => setDialog('account')}>{initials}</button>}
    overlays={<>
      {dialog === 'account' && <Modal title="Your account" eyebrow="" onClose={() => setDialog(null)}><div className="modal-body"><p>{name} · {role}</p><p>{school}</p>
        {previewActions ?? <><WorkspaceRoleSwitcher workspaceId={workspaceId} currentRole={role}/>
        <PasswordResetHelp workspaceId={workspaceId}/>
        <DemoSignOut/></>}</div></Modal>}
      {dialog === 'search' && <Modal title="Search school pages" eyebrow="" className="app-search-dialog" onClose={() => setDialog(null)}>
        <div className="modal-body"><GooeySearch aria-label="Find a page" placeholder="Find a page" value={query} onChange={event => setQuery(event.target.value)}/>
          <div className="app-switcher-links">{results.map(result => <a key={result.id} href={result.href} onClick={event => { event.preventDefault(); navigate(result); }}>{result.label}<Icon name="arrow" size={14}/></a>)}</div>
          {!results.length && <p className="app-empty-copy" role="status">No matching pages.</p>}
        </div>
      </Modal>}
    </>}
  ><div id="staff-overview" className="app-data-stack"><ChangeFeedProvider workspaceId={previewActions ? undefined : workspaceId} refreshOn={staffRefreshSources}>{children}</ChangeFeedProvider></div></ApplicationShell>;
}
