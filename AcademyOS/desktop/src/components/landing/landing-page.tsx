'use client';

import {MarketingShell} from './marketing-shell';
import {SchoolPricing} from './school-pricing';
import {FeatureBento} from './home/bento';
import {ClosingCta, Faq, RoleMarquee} from './home/closing';
import {ModuleDock} from './home/dock';
import {Hero} from './home/hero';
import {SetupSteps} from './home/steps';
import {TrustSection} from './home/trust';
import './home/home.css';

/** The homepage. MarketingShell supplies the navbar, footer and the Motion settings (reduced motion included). */
export function LandingPage() {
  return <MarketingShell layout="homepage">
    <main id="landing-main" tabIndex={-1}>
      <Hero/>
      <RoleMarquee/>
      <ModuleDock/>
      <FeatureBento/>
      <SetupSteps/>
      <TrustSection/>
      <div className="mh-section mh-pricing-wrap"><SchoolPricing className="mh-wrap"/></div>
      <Faq/>
      <ClosingCta/>
    </main>
  </MarketingShell>;
}
