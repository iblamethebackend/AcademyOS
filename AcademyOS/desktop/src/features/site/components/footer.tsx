'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {BrandMark, BrandWordmark} from '@/shared/ui/brand';
import {AppearanceSwitch} from '@/shared/ui/mac-chrome';

export const footerColumns: {label: string; links: [string, string][]}[] = [
  {label: 'Product', links: [['School management', '/product/school'], ['People & admissions', '/product/students'], ['Teaching & learning', '/product/learning'], ['Operations & fees', '/product/operations'], ['Campus services', '/product/campus-life'], ['Try the sample school', '/platform/try-now']]},
  {label: 'Workspaces', links: [['Director', '/workspaces/director'], ['Teacher', '/workspaces/teacher'], ['Staff', '/workspaces/staff'], ['Families', '/workspaces/families'], ['Students', '/workspaces/students']]},
  {label: 'Resources', links: [['Pricing', '/pricing'], ['How it works', '/how-it-works'], ['Field guides', '/blog'], ['Compare', '/compare'], ['FAQ', '/faq']]},
  {label: 'Company', links: [['About', '/about'], ['Contact', '/contact'], ['Book a demo', '/book-a-demo'], ['Trust Centre', '/legal'], ['Security', '/security']]},
];

/** The site footer, identical on every public page. */
export function SiteFooter({theme, toggleTheme, paused, reduced, toggleMotion}: {
  theme: 'light' | 'dark'; toggleTheme: () => void; paused: boolean; reduced: boolean; toggleMotion: () => void;
}) {
  const path = usePathname();
  return <footer className="mh-footer">
    <div className="mh-wrap">
      <div className="mh-footer-grid">
        <div className="mh-footer-brand">
          <Link href="/" className="mh-brand" aria-label="AcademyOS home"><BrandMark/><BrandWordmark/></Link>
          <p>The operating system for schools, from a single campus to a multi-campus group.</p>
          <div className="mh-footer-controls">
            <AppearanceSwitch theme={theme} onToggle={toggleTheme}/>
            <button type="button" className="mh-footer-motion" disabled={reduced} aria-pressed={paused} onClick={toggleMotion}>
              {reduced ? 'Motion reduced by your system' : paused ? 'Turn motion on' : 'Reduce motion'}
            </button>
          </div>
        </div>
        {footerColumns.map(column => <nav key={column.label} aria-label={column.label}>
          <h2>{column.label}</h2>
          <ul>{column.links.map(([label, href]) => <li key={href}><Link href={href} prefetch={false} aria-current={path === href ? 'page' : undefined}>{label}</Link></li>)}</ul>
        </nav>)}
      </div>
      <div className="mh-footer-legal">
        <span>© {new Date().getFullYear()} AcademyOS. All rights reserved.</span>
        <nav aria-label="Legal"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refunds">Refunds</Link><Link href="/dpa">DPA</Link></nav>
      </div>
    </div>
  </footer>;
}
