'use client';

import Link from 'next/link';
import {ArrowRight, RotateCcw} from 'lucide-react';
import type {ReactNode} from 'react';
import {BrandMark, BrandWordmark} from './brand';
import {useTheme} from './theme-toggle';
import '@/features/site/components/site.css';
import './system-page.css';

const helpLinks: [string, string, string][] = [
  ['Product', '/product/school', 'What AcademyOS covers today'],
  ['Pricing', '/pricing', 'Plans and the rollout planner'],
  ['Field guides', '/blog', 'Step-by-step setup walkthroughs'],
  ['Contact', '/contact', 'Find the right help'],
];

/** 404 and error screens: one code, one sentence, one primary action and a short list of useful places. */
export function SystemPage({code, title, body, onRetry, standalone = false}: {
  code: string; title: string; body: ReactNode; onRetry?: () => void; standalone?: boolean;
}) {
  const {theme} = useTheme();
  return <div className="site-page sys-page" data-theme={theme} data-standalone={standalone}>
    <header className="mh-wrap sys-bar"><Link href="/" className="mh-brand" aria-label="AcademyOS home"><BrandMark/><BrandWordmark/></Link></header>
    <main id="landing-main" className="mh-wrap sys-main" tabIndex={-1}>
      <p className="sys-code">{code}</p>
      <h1 className="sp-title sp-title-md">{title}</h1>
      <p className="sp-lede">{body}</p>
      <div className="mh-actions">
        {onRetry
          ? <button type="button" className="mh-btn" data-tone="primary" onClick={onRetry}><RotateCcw size={17} aria-hidden="true"/><span>Try again</span></button>
          : <Link href="/" className="mh-btn" data-tone="primary"><span>Go to the homepage</span><ArrowRight size={17} aria-hidden="true"/></Link>}
        {onRetry && <Link href="/" className="mh-btn" data-tone="glass">Go to the homepage</Link>}
      </div>
      <nav className="sys-links" aria-label="Helpful pages">
        <h2>Or head somewhere useful</h2>
        <ul className="mh-group">{helpLinks.map(([label, href, note]) => <li key={href}>
          <Link href={href} className="mh-group-row mh-group-link"><span><strong>{label}</strong><small>{note}</small></span><ArrowRight size={16} aria-hidden="true"/></Link>
        </li>)}</ul>
      </nav>
    </main>
  </div>;
}
