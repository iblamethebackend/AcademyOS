'use client';

import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {CampusExplorer} from './campus-3d/explorer';
import {MarketingShell} from './marketing-shell';
import {ProductPreview} from './product-preview';
import {ActionLink, PageIntro, Reveal, Wallpaper} from '@/features/site/components/primitives';
import '@/features/site/components/pages.css';
import './product-preview-theme.css';

const roles = [
  ['School owner', 'Review campus setup, team invitations and the academic year before opening the school workspace.', 'workspaces/director'],
  ['Campus lead', 'Keep a campus profile with the person in charge, the staff roster and the students assigned there.', 'product/school'],
  ['Teacher', 'Join through a verified invitation and open the teacher dashboard for your school membership.', 'workspaces/teacher'],
  ['Department head', 'Choose a department template and track each item through the stages that fit the team.', 'blog/department-handoffs'],
  ['School office', 'Review student records, campus assignments and staff invitations before the school year begins.', 'product/students'],
  ['Support staff', 'Open the staff dashboard for your assigned campuses, school role and outstanding work.', 'workspaces/staff'],
];

export function WorkspaceDemoPage() {
  return <MarketingShell layout="demo">
    <main id="landing-main" className="sp-main" tabIndex={-1}>
      <section id="platform-demo" className="sp-product-hero" aria-labelledby="ac-demo-title">
        <Wallpaper/>
        <div className="mh-wrap">
          <PageIntro title={<span id="ac-demo-title">Take a look inside.</span>} lede="Switch campuses, browse the people directory and see how school setup fits together in an interactive example.">
            <div className="mh-actions"><ActionLink href="/platform/preview/access" tone="glass" size="md" arrow>Explore the 27 role dashboards</ActionLink></div>
          </PageIntro>
          <Reveal className="sp-demo-frame app-demo-surface" y={32}><ProductPreview/></Reveal>
        </div>
      </section>
      <section id="workspace" className="mh-section" aria-labelledby="ac-roles-title">
        <div className="mh-wrap sp-demo-roles">
          <div><h2 id="ac-roles-title" className="sp-h2">One school. Different working days.</h2><p className="mh-lede" style={{marginTop: 14}}>Pick a role to see what each team can do in its school workspace.</p></div>
          <ul className="mh-group">{roles.map(([label, body, href]) => <li key={label}>
            <Link href={'/' + href} className="mh-group-row mh-group-link"><span><strong>{label}</strong><small>{body}</small></span><ArrowRight size={16} aria-hidden="true"/></Link>
          </li>)}</ul>
        </div>
      </section>
      <section id="campus-map" className="mh-section mh-wrap sp-demo-campus" tabIndex={-1} aria-labelledby="campus-showcase-title">
        <header><h2 id="campus-showcase-title" className="sp-h2">Explore a connected campus.</h2><p className="mh-lede" style={{marginTop: 14}}>Visit the school’s buildings and see where each department fits into the day.</p></header>
        <CampusExplorer/>
      </section>
    </main>
  </MarketingShell>;
}
