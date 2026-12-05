'use client';

import type {MarketingPage} from './marketing-catalog';
import {MarketingShell} from './marketing-shell';
import {AboutPage, ContactPage, FaqPage, HowItWorksPage, PricingPage, ReadinessPage} from '@/features/site/components/resource-pages';
import {CompareIndex, ComparePage, GuideArticle, GuidesIndex, ProductPage, TrustIndex, TrustTopic, WorkspacePage} from '@/features/site/components/catalog-pages';
import {GuideResourceWindow} from '@/features/site/components/guide-resource-window';
import {guideResourceFor} from '@/features/site/components/guide-resources';
import '@/features/site/components/pages.css';

type DetailProps = {page: MarketingPage; scope: {campuses?: string; staff?: string; rollout?: string}; focus?: string};

/** Picks the page template for a catalog entry. Each archetype has its own composition (see docs/DESIGN-SYSTEM.md). */
function PageBody({page, scope, focus}: DetailProps) {
  if (page.comparison) return <ComparePage page={page}/>;
  switch (page.group) {
    case 'Product': return <ProductPage page={page}/>;
    case 'Workspaces': return <WorkspacePage page={page}/>;
    case 'Field guides': return <GuideArticle page={page}/>;
    case 'Trust centre': return <TrustTopic page={page}/>;
  }
  switch (page.path) {
    case 'blog': return <GuidesIndex page={page}/>;
    case 'compare': return <CompareIndex page={page}/>;
    case 'legal': return <TrustIndex page={page}/>;
    case 'pricing': return <PricingPage page={page}/>;
    case 'faq': return <FaqPage page={page}/>;
    case 'how-it-works': return <HowItWorksPage page={page}/>;
    case 'contact': return <ContactPage page={page}/>;
    case 'about': return <AboutPage page={page}/>;
    case 'tools/readiness-check':
    case 'platform/school-report': return <ReadinessPage page={page} scope={scope} focus={focus}/>;
  }
  return <TrustTopic page={page}/>;
}

export function MarketingDetail(props: DetailProps) {
  const {page}=props;
  const body=<PageBody key={page.path} {...props}/>;
  return <MarketingShell>
    <main id="landing-main" className="sp-main" tabIndex={-1} data-page={page.path}>
      {guideResourceFor(page.path)?<GuideResourceWindow key={page.path} path={page.path} title={page.label}>{body}</GuideResourceWindow>:body}
    </main>
  </MarketingShell>;
}
