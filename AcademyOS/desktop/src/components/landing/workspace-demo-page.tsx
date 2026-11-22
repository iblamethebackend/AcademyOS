'use client';

import {CampusExplorer} from './campus-3d/explorer';
import Link from 'next/link';
import {MarketingShell} from './marketing-shell';
import {RoleStudio} from './platform-sections';
import {ProductPreview} from './product-preview';
import './home.css';

export function WorkspaceDemoPage(){
 return <MarketingShell layout="demo">
  <main id="landing-main" className="lp-main ac-home" tabIndex={-1}>
   <section id="platform-demo" className="ac-demo-section" aria-labelledby="ac-demo-title">
    <div className="lp-wrap">
     <header className="ac-section-heading">
      <h1 id="ac-demo-title">Take a look inside.</h1>
      <p>Switch campuses, browse the people directory and see how school setup fits together in an interactive example.</p>
      <Link className="button" href="/platform/preview/access">Explore the 27 role dashboards ↗</Link>
     </header>
     <div className="os-demo-frame app-demo-surface"><ProductPreview/></div>
    </div>
   </section>
   <RoleStudio/>
   <section id="campus-map" className="os-section lp-wrap os-campus-showcase" tabIndex={-1} aria-labelledby="campus-showcase-title">
    <header className="ac-section-heading">
     <h2 id="campus-showcase-title">Explore a connected campus.</h2>
     <p>Visit the school’s buildings and see where each department fits into the day.</p>
    </header>
    <CampusExplorer/>
   </section>
  </main>
 </MarketingShell>;
}
