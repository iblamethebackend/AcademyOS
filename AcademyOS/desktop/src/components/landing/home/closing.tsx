'use client';

import Link from 'next/link';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowUpRight, ChevronDown} from 'lucide-react';
import {useId, useState} from 'react';
import {BrandMark, BrandWordmark} from '../../brand';
import {AppearanceSwitch} from '../../ui/mac-chrome';
import {usePublicSettings} from '../marketing-shell';
import {faqs, footerColumns, links, roleDashboards} from './content';
import {ActionLink, Reveal, SectionHeading, Wallpaper, spring} from './primitives';

/** The single marquee on the page: every role dashboard, each one a live preview link. */
export function RoleMarquee() {
  const {paused} = usePublicSettings();
  const [held, setHeld] = useState(false);
  return <section className="mh-roles" id="solutions" aria-labelledby="mh-roles-title">
    <div className="mh-wrap mh-roles-head">
      <h2 id="mh-roles-title"><strong>27 role dashboards.</strong> Open any of them.</h2>
      <button type="button" className="mh-text-link" onClick={() => setHeld(value => !value)} disabled={paused} aria-pressed={held || paused}>
        {paused || held ? 'Paused' : 'Pause'}
      </button>
    </div>
    <div className="mh-marquee" data-still={held || paused}>
      {[false, true].map(copy => <ul key={String(copy)} className="mh-marquee-track" aria-hidden={copy || undefined}>
        {roleDashboards.map(([slug, label]) => <li key={slug}>
          <Link href={`/platform/preview/${slug}`} prefetch={false} tabIndex={copy ? -1 : undefined} className="mh-role-pill">
            {label}<ArrowUpRight size={13} strokeWidth={2.2} aria-hidden="true"/>
          </Link>
        </li>)}
      </ul>)}
    </div>
  </section>;
}

export function Faq() {
  const id = useId();
  const [open, setOpen] = useState<number | null>(0);
  return <section className="mh-section mh-faq-section" id="faq" aria-labelledby="mh-faq-title">
    <div className="mh-wrap mh-faq-layout">
      <div className="mh-faq-intro">
        <SectionHeading id="mh-faq-title" align="start" title="Questions schools ask us.">
          Something we have not covered? Ask us directly.
        </SectionHeading>
        <Reveal><Link href="/contact" className="mh-text-link">Contact the team<ArrowUpRight size={15} aria-hidden="true"/></Link></Reveal>
      </div>
      <Reveal className="mh-faq-list" y={32}>
        {faqs.map(([question, answer], index) => {
          const expanded = open === index;
          return <div className="mh-faq-item" key={question} data-open={expanded}>
            <h3>
              <button type="button" id={`${id}-q-${index}`} aria-expanded={expanded} aria-controls={`${id}-a-${index}`}
                onClick={() => setOpen(expanded ? null : index)}>
                <span>{question}</span>
                <motion.span className="mh-faq-chevron" animate={{rotate: expanded ? 180 : 0}} transition={spring} aria-hidden="true"><ChevronDown size={18} strokeWidth={2.2}/></motion.span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {expanded && <motion.div id={`${id}-a-${index}`} role="region" aria-labelledby={`${id}-q-${index}`} className="mh-faq-answer"
                initial={{height: 0, opacity: 0}} animate={{height: 'auto', opacity: 1}} exit={{height: 0, opacity: 0}}
                transition={{height: spring, opacity: {duration: 0.2}}}>
                <p>{answer}</p>
              </motion.div>}
            </AnimatePresence>
          </div>;
        })}
      </Reveal>
    </div>
  </section>;
}

export function ClosingCta() {
  return <section className="mh-wrap mh-closing" aria-labelledby="mh-closing-title">
    <Reveal className="mh-closing-panel" y={48}>
      <Wallpaper variant="panel"/>
      <motion.span className="mh-closing-mark" aria-hidden="true" initial={{scale: 0.6, opacity: 0, rotate: -40}}
        whileInView={{scale: 1, opacity: 1, rotate: 0}} viewport={{once: true}} transition={{type: 'spring', stiffness: 90, damping: 14, delay: 0.15}}>
        <BrandMark/>
      </motion.span>
      <h2 id="mh-closing-title">See your school on AcademyOS.</h2>
      <p>We will walk through your campuses, roles and fee structure, then plan the rollout with you.</p>
      <div className="mh-hero-actions">
        <ActionLink href={links.demo} arrow>Book a demo</ActionLink>
        <ActionLink href={links.start} tone="glass">Get started</ActionLink>
      </div>
    </Reveal>
  </section>;
}

export function HomeFooter() {
  const {theme, toggleTheme, paused, reduced, toggleMotion} = usePublicSettings();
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
          <ul>{column.links.map(([label, href]) => <li key={href}><Link href={href} prefetch={false}>{label}</Link></li>)}</ul>
        </nav>)}
      </div>
      <div className="mh-footer-legal">
        <span>© {new Date().getFullYear()} AcademyOS. All rights reserved.</span>
        <nav aria-label="Legal"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refunds">Refunds</Link><Link href="/dpa">DPA</Link></nav>
      </div>
    </div>
  </footer>;
}
