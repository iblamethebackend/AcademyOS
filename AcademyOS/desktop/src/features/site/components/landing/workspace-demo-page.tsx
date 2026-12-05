'use client';

import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import {CampusExplorer} from './campus-3d/explorer';
import {MarketingShell} from './marketing-shell';
import {ProductPreview} from './product-preview';
import {ActionLink, PageIntro, Wallpaper} from '@/features/site/components/primitives';
import {dashboardScreens,previewHref} from '@/features/staff-shell/components/role-dashboard/model';
import '@/features/site/components/pages.css';

export function WorkspaceDemoPage() {
  return <MarketingShell layout="demo">
    <main id="landing-main" className="sp-main" tabIndex={-1}>
      <section id="platform-demo" className="sp-product-hero" aria-labelledby="ac-demo-title">
        <Wallpaper/>
        <div className="mh-wrap">
          <PageIntro title={<span id="ac-demo-title">Take a look inside.</span>} lede="Switch campuses and explore today’s classes, attendance and teacher activity in a sample Director workspace.">
            <div className="mh-actions"><ActionLink href="#workspace" tone="glass" size="md" arrow>Explore the 27 role dashboards</ActionLink></div>
          </PageIntro>
          <div className="sp-demo-frame"><ProductPreview/></div>
        </div>
      </section>
      <section id="workspace" className="mh-section" aria-labelledby="ac-roles-title">
        <div className="mh-wrap sp-demo-roles">
          <div><h2 id="ac-roles-title" className="sp-h2">Role dashboards</h2><p className="mh-lede" style={{marginTop: 14}}>Pick a role to explore its workspace with sample data.</p></div>
          <ul className="sp-preview-roles">{dashboardScreens.map(({slug,role}) => <li key={slug}>
            <Link href={previewHref(slug)} prefetch={false} className="mh-role-pill">{role}<ArrowUpRight size={13} aria-hidden="true"/></Link>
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
