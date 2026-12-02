'use client';

import {MotionConfig} from 'motion/react';
import type {ReactNode} from 'react';
import {MarketingShell, usePublicSettings} from './marketing-shell';
import {SchoolPricing} from './school-pricing';
import {FeatureBento} from './home/bento';
import {ClosingCta, Faq, HomeFooter, RoleMarquee} from './home/closing';
import {ModuleDock} from './home/dock';
import {Hero} from './home/hero';
import {SetupSteps} from './home/steps';
import {TrustSection} from './home/trust';
import './home/home.css';

/** Honour the OS setting and the site's own "Reduce motion" switch for every Motion animation. */
function HomeMotion({children}: {children: ReactNode}) {
  const {paused} = usePublicSettings();
  return <MotionConfig reducedMotion={paused ? 'always' : 'never'}>{children}</MotionConfig>;
}

export function LandingPage() {
  return <MarketingShell layout="homepage">
    <HomeMotion>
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
      <HomeFooter/>
    </HomeMotion>
  </MarketingShell>;
}
