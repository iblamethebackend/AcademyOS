'use client';

import Link from 'next/link';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowRight, Building2, Check, ChevronDown, Download, KeyRound, Mail, MessagesSquare, ScrollText, Search} from 'lucide-react';
import {useId, useState} from 'react';
import {TrafficLights} from '@/shared/ui/mac-chrome';
import {SchoolPricing} from './landing/school-pricing';
import {featureGroups, featureStatusLabels, landingFaqs, landingFeatures, type LandingFeatureStatus} from './landing/feature-catalog';
import {products, workflowSteps, type MarketingPage} from './landing/marketing-catalog';
import {dockModules} from './landing/home/content';
import {AppIcon, ClosingBand, PageIntro, Reveal, TextLink, spring} from './primitives';
import {SiteEmpty} from './states';
import {productVisuals} from './visuals';

const home = {label: 'AcademyOS', href: '/'};

/* ---------- Pricing ---------- */
const rolloutIds = ['campus-pilot', 'school-rollout', 'multi-campus'];
const plans = [
  ['Campus pilot', 'Confirm the basics with one team.', 'School identity and primary campus', 'One department board', 'A verified staff invitation'],
  ['School rollout', 'Bring teams into one school workspace.', 'Campus roster checks', 'Department templates and owners', 'Academic year and launch checklist'],
  ['Multi-campus rollout', 'Coordinate more than one site.', 'An in-charge for each campus', 'Shared staff assignments', 'A review with each location lead'],
];

function Segmented({options, selected, onSelect, label}: {options: string[]; selected: number; onSelect: (i: number) => void; label: string}) {
  const id = useId();
  return <div className="mh-switcher" role="group" aria-label={label}>
    {options.map((option, i) => <button key={option} type="button" className="mh-switcher-tab" aria-pressed={selected === i} onClick={() => onSelect(i)}>
      {selected === i && <motion.span layoutId={id + '-thumb'} className="mh-switcher-thumb" transition={spring}/>}
      <span className="mh-switcher-text">{option}</span>
    </button>)}
  </div>;
}

function CostWorksheet() {
  const id = useId();
  const [quote, setQuote] = useState(''), [annual, setAnnual] = useState(false);
  const total = Number(quote) * (annual ? 12 : 1);
  const valid = quote.trim() !== '' && Number.isFinite(total) && total >= 0 && Number(quote) <= 100000000;
  return <div className="sp-budget">
    <div>
      <label className="mh-field-label" htmlFor={id}>Monthly quote (INR)</label>
      <input id={id} className="mh-input" type="number" min="0" max="100000000" step="0.01" inputMode="decimal" value={quote} onChange={e => setQuote(e.target.value)} placeholder="Enter an amount"/>
    </div>
    <Segmented label="Budget period" options={['Monthly', 'Annual']} selected={annual ? 1 : 0} onSelect={i => setAnnual(Boolean(i))}/>
    <output className="sp-budget-total" htmlFor={id} aria-live="polite">{valid ? new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 2}).format(total) : 'Not calculated'}</output>
  </div>;
}

function RolloutPlanner() {
  const id = useId();
  const [campuses, setCampuses] = useState(1), [staff, setStaff] = useState(12), [chosen, setChosen] = useState<number | null>(null);
  const recommended = campuses > 1 ? 2 : staff > 20 ? 1 : 0, selected = chosen ?? recommended;
  return <section className="mh-section" id="rollout-planner" aria-labelledby={id + '-title'}>
    <div className="mh-wrap sp-planner">
      <div className="sp-planner-copy">
        <h2 id={id + '-title'} className="sp-h2">Size the first step.</h2>
        <p className="mh-lede">Use your campus and team counts to compare rollout options. Public subscription rates have not been announced.</p>
      </div>
      <Reveal className="mh-window-frame sp-planner-window" y={24}>
        <div className="mh-window-bar"><TrafficLights/><span className="mh-window-title">Rollout planner</span></div>
        <div className="sp-planner-body">
          <div className="sp-planner-controls">
            <label htmlFor={id + '-campuses'}><span>Campuses</span><output>{campuses}</output></label>
            <input id={id + '-campuses'} className="sp-range" type="range" min="1" max="20" value={campuses} onChange={e => { setCampuses(+e.target.value); setChosen(null); }}/>
            <label htmlFor={id + '-staff'}><span>Staff members</span><output>{staff}</output></label>
            <input id={id + '-staff'} className="sp-range" type="range" min="1" max="500" value={staff} onChange={e => { setStaff(+e.target.value); setChosen(null); }}/>
            <div className="sp-planner-suggest" aria-live="polite"><span>Suggested rollout</span><strong>{plans[recommended][0]}</strong><p>{plans[recommended][1]}</p></div>
          </div>
          <div className="sp-planner-result">
            <Segmented label="Compare rollout options" options={plans.map(x => x[0])} selected={selected} onSelect={setChosen}/>
            <ul className="sp-checks" key={selected}>{plans[selected].slice(2).map(v => <li key={v}><Check size={15} strokeWidth={2.6} aria-hidden="true"/>{v}</li>)}</ul>
            <TextLink href={'/platform/school-report?campuses=' + campuses + '&staff=' + staff + '&rollout=' + rolloutIds[selected]}>Build my rollout report</TextLink>
          </div>
        </div>
      </Reveal>
      <details className="sp-disclosure">
        <summary><span>Estimate a monthly or annual school budget</span><ChevronDown size={18} aria-hidden="true"/></summary>
        <p>Enter your own monthly quote to estimate the cost over a year.</p>
        <CostWorksheet/>
      </details>
    </div>
  </section>;
}

export function PricingPage({page}: {page: MarketingPage}) {
  return <>
    <div className="mh-wrap"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}/></div>
    <div className="sp-pricing"><SchoolPricing className="mh-wrap" title="Compare AcademyOS plans"/></div>
    <RolloutPlanner/>
    <ClosingBand title="Get a written quote for your school." body="A short call is enough to scope your campuses and modules."/>
  </>;
}

/* ---------- How it works ---------- */
const stepIcons = [ScrollText, Building2, KeyRound, MessagesSquare, Check];
export function HowItWorksPage({page}: {page: MarketingPage}) {
  return <>
    <div className="mh-wrap"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}/></div>
    <section className="mh-wrap sp-timeline-wrap" aria-label="Setup sequence">
      <ol className="sp-timeline">
        {workflowSteps.map(([stage, headline, record, details, next, guide], index) => {
          const Icon = stepIcons[index];
          return <Reveal as="li" key={stage} className="sp-timeline-step" y={20}>
            <div className="sp-timeline-marker" aria-hidden="true"><Icon size={18} strokeWidth={2}/></div>
            <div className="sp-timeline-copy">
              <p className="sp-timeline-stage">{stage}</p>
              <h2 className="sp-h3">{headline}</h2>
              <TextLink href={'/' + guide}>Read the walkthrough</TextLink>
            </div>
            <dl className="sp-record">
              <div><dt>Record</dt><dd>{record}</dd></div>
              <div><dt>Key details</dt><dd>{details}</dd></div>
              <div><dt>Next action</dt><dd>{next}</dd></div>
            </dl>
          </Reveal>;
        })}
      </ol>
    </section>
    <ClosingBand title="Check where your school is today." body="The readiness checker turns these five foundations into a checklist for your next team meeting."/>
  </>;
}

/* ---------- FAQ ---------- */
const faqRows = [...landingFaqs.map((f, i) => ({...f, group: ['Platform', 'Accounts', 'Accounts', 'Platform', 'Roadmap'][i]})),
  {question: 'Does AcademyOS publish subscription prices?', answer: 'Public rates and billing intervals have not been announced. The rollout planner helps schools scope their setup.', group: 'Rollout'},
  {question: 'What does the readiness checker save?', answer: 'The checklist runs in this browser. You can download the result yourself. The public tool does not submit your answers to the school workspace.', group: 'Rollout'},
  {question: 'Can a department have its own workflow?', answer: 'Yes. Use a predefined department type or a custom workspace and record the owner, status and next action for each item.', group: 'Platform'},
];
const faqGroups = ['All', 'Accounts', 'Platform', 'Rollout', 'Roadmap'];

export function FaqPage({page}: {page: MarketingPage}) {
  const id = useId();
  const [query, setQuery] = useState(''), [group, setGroup] = useState(0), [open, setOpen] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const filtered = faqRows.filter(row => (!group || faqGroups[group] === row.group) && (row.question + ' ' + row.answer).toLowerCase().includes(q));
  const sections = faqGroups.slice(1).map(name => ({name, rows: filtered.filter(row => row.group === name)})).filter(s => s.rows.length);
  return <>
    <div className="mh-wrap sp-faq">
      <aside className="sp-faq-side">
        <PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary} size="md"/>
        <div className="mh-search"><Search size={17} aria-hidden="true"/><input className="mh-input" type="search" placeholder="Search questions" aria-label="Search questions" value={query} onChange={e => setQuery(e.target.value)}/></div>
        <nav className="sp-faq-groups" aria-label="FAQ category">
          {faqGroups.map((name, i) => <button key={name} type="button" aria-pressed={group === i} onClick={() => setGroup(i)}>
            <span>{name}</span><span className="sp-count">{i ? faqRows.filter(r => r.group === name).length : faqRows.length}</span>
          </button>)}
        </nav>
        <p className="sp-faq-help">Still need help? <TextLink href="/contact">Contact the team</TextLink></p>
      </aside>
      <div className="sp-faq-list" id="faq" aria-live="polite">
        {sections.map(section => <section key={section.name} aria-labelledby={id + section.name}>
          <h2 id={id + section.name} className="sp-faq-heading">{section.name}</h2>
          <div className="mh-group">
            {section.rows.map(row => {
              const expanded = open === row.question;
              const key = id + row.question.replace(/\W+/g, '');
              return <div className="sp-faq-item" key={row.question} data-open={expanded}>
                <h3><button type="button" aria-expanded={expanded} aria-controls={key} onClick={() => setOpen(expanded ? null : row.question)}>
                  <span>{row.question}</span><ChevronDown size={18} strokeWidth={2.2} aria-hidden="true"/>
                </button></h3>
                <AnimatePresence initial={false}>
                  {expanded && <motion.div id={key} role="region" className="sp-faq-answer" initial={{height: 0, opacity: 0}} animate={{height: 'auto', opacity: 1}} exit={{height: 0, opacity: 0}} transition={{height: spring, opacity: {duration: .2}}}>
                    <p>{row.answer}</p>
                  </motion.div>}
                </AnimatePresence>
              </div>;
            })}
          </div>
        </section>)}
        {!filtered.length && <SiteEmpty title="No matching questions" action={<button type="button" className="mh-text-link" onClick={() => { setQuery(''); setGroup(0); }}>Clear filters</button>}>Try a different word or category.</SiteEmpty>}
      </div>
    </div>
    <ClosingBand/>
  </>;
}

/* ---------- Contact ---------- */
const contactTopics = [
  {name: 'Account access', body: 'Recover a password for an existing account. Your school administrator can resend an expired invitation.', href: '/reset-password', link: 'Recover password', icon: KeyRound, tint: ['#ff9f0a', '#ff6b00'] as [string, string]},
  {name: 'School records', body: 'Your school administrator manages roster corrections, role changes and campus assignments.', href: '/dpdp', link: 'Read the data request guide', icon: ScrollText, tint: ['#5ac8fa', '#007aff'] as [string, string]},
  {name: 'Rollout planning', body: 'Explore the sample campus with colleagues, then prepare a rollout brief for your school lead.', href: '/platform/school-report', link: 'Build a school report', icon: Building2, tint: ['#7d7aff', '#5856d6'] as [string, string]},
];
export function ContactPage({page}: {page: MarketingPage}) {
  const id = useId();
  const [topic, setTopic] = useState(0), [notes, setNotes] = useState('');
  const selected = contactTopics[topic];
  const subject = 'AcademyOS | ' + selected.name;
  const body = 'Hello,\n\n' + notes.trim() + '\n\nThank you.';
  const recipient = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || '';
  return <>
    <div className="mh-wrap"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}/></div>
    <section className="mh-wrap sp-contact" aria-labelledby={id + '-q'}>
      <div>
        <h2 id={id + '-q'} className="sp-h3">What do you need help with?</h2>
        <div className="sp-topics" role="radiogroup" aria-labelledby={id + '-q'}>
          {contactTopics.map((t, i) => <button key={t.name} type="button" role="radio" aria-checked={topic === i} className="sp-topic" onClick={() => setTopic(i)}>
            <AppIcon module={t} size={36}/>
            <span><strong>{t.name}</strong><small>{t.body}</small></span>
            <span className="sp-radio" aria-hidden="true"/>
          </button>)}
        </div>
        <p className="sp-topic-link"><TextLink href={selected.href}>{selected.link}</TextLink></p>
      </div>
      <Reveal className="mh-window-frame sp-compose" y={24}>
        <div className="mh-window-bar"><TrafficLights/><span className="mh-window-title">New message</span></div>
        <dl className="sp-compose-head">
          <div><dt>To</dt><dd>{recipient || <span className="mh-muted">Your school administrator</span>}</dd></div>
          <div><dt>Subject</dt><dd>{subject}</dd></div>
        </dl>
        <div className="sp-compose-body">
          <label className="mh-field-label" htmlFor="request-notes">Draft an email</label>
          <textarea id="request-notes" className="mh-input" rows={6} maxLength={1200} placeholder="Describe what you need help with…" value={notes} onChange={e => setNotes(e.target.value)}/>
          <small>{recipient ? 'Your email app will open a draft addressed to ' + recipient + '.' : 'Add your school administrator as the recipient in your email app.'}</small>
          <a className="mh-btn" data-tone="primary" data-size="md" href={'mailto:' + encodeURIComponent(recipient) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)}>
            <Mail size={16} aria-hidden="true"/><span>Open email draft</span>
          </a>
        </div>
      </Reveal>
    </section>
    <section className="mh-wrap sp-contact-more" aria-label="Other routes">
      <ul className="sp-inline-links">
        <li><TextLink href="/book-a-demo">Book a walkthrough for your school</TextLink></li>
        <li><TextLink href="/faq">Read the FAQ</TextLink></li>
        <li><TextLink href="/legal">Visit the Trust Centre</TextLink></li>
      </ul>
    </section>
  </>;
}

/* ---------- About ---------- */
const statusOrder: LandingFeatureStatus[] = ['available', 'prototype', 'planned'];
export function AboutPage({page}: {page: MarketingPage}) {
  const counts = statusOrder.map(status => ({status, count: landingFeatures.filter(f => f.status === status).length}));
  return <>
    <div className="mh-wrap sp-about-intro">
      <PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}/>
    </div>
    <section className="mh-wrap sp-essay" aria-label="About AcademyOS">
      {page.sections.map(section => <Reveal key={section.title} className="sp-essay-block" y={20}>
        <h2 className="sp-h3">{section.title}</h2><p>{section.body}</p>
      </Reveal>)}
    </section>
    <section className="mh-section" aria-labelledby="sp-about-apps">
      <div className="mh-wrap sp-about-apps">
        <div className="sp-about-apps-copy">
          <h2 id="sp-about-apps" className="sp-h2">Every department, one record.</h2>
          <p className="mh-lede">The platform is built module by module. The catalogue says plainly what is ready and what is still planned.</p>
          <dl className="sp-stats">{counts.map(({status, count}) => <div key={status}><dt>{featureStatusLabels[status]}</dt><dd>{count}</dd></div>)}</dl>
          <TextLink href="/product/school">Explore the product</TextLink>
        </div>
        <ul className="sp-launchpad" aria-label="School apps">
          {dockModules.flat().map(module => <li key={module.name}><Link href={module.href} prefetch={false}><AppIcon module={module} size={52}/><span>{module.name}</span></Link></li>)}
        </ul>
      </div>
    </section>
    <ClosingBand/>
  </>;
}

/* ---------- Readiness checker and school report ---------- */
const readinessRows = ['Owner email verified', 'Campus roster reviewed', 'First teacher joined', 'Department owner assigned', 'Academic year confirmed'];
export function ReadinessPage({page, scope, focus}: {page: MarketingPage; scope: {campuses?: string; staff?: string; rollout?: string}; focus?: string}) {
  const id = useId();
  const report = page.path === 'platform/school-report';
  const [checked, set] = useState<number[]>([]), [downloaded, setDownloaded] = useState(false);
  const topic = workflowSteps.find(s => s[0] === focus);
  const scopeLine = [plans[rolloutIds.indexOf(scope.rollout || '')]?.[0], scope.campuses && scope.campuses + (scope.campuses === '1' ? ' campus' : ' campuses'), scope.staff && scope.staff + (scope.staff === '1' ? ' staff member' : ' staff members')].filter(Boolean).join(' · ');
  const nextSteps = workflowSteps.filter((_, i) => !checked.includes(i));
  const percent = checked.length * 20;
  function download() {
    const text = ['AcademyOS school rollout report', scopeLine, 'Ready: ' + checked.length + ' of ' + readinessRows.length, '', ...readinessRows.map((v, i) => (checked.includes(i) ? '[x] ' : '[ ] ') + v), '', 'Next steps', ...nextSteps.map(x => x[4] + ' – ' + location.origin + '/' + x[5])].filter(Boolean).join('\n');
    const a = document.createElement('a'); const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
    a.href = url; a.download = 'academyos-rollout-report.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setDownloaded(true);
  }
  const circumference = 2 * Math.PI * 52;
  return <>
    <div className="mh-wrap"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}>
      {topic && <p className="sp-note"><Check size={15} strokeWidth={2.6} aria-hidden="true"/>Your starting point: {topic[0]}. {topic[4]}.</p>}
    </PageIntro></div>
    <section className="mh-wrap sp-ready" data-variant={report ? 'report' : 'check'} aria-labelledby={id + '-title'}>
      <div className="sp-ready-list">
        <p className="sp-ready-scope">{scopeLine || 'School launch checklist'}</p>
        <h2 id={id + '-title'} className="sp-h3">Your rollout readiness</h2>
        <p className="mh-muted">Mark the steps your school has completed.</p>
        <div className="mh-group sp-ready-group">
          {readinessRows.map((v, i) => <label key={v} htmlFor={id + i} className="sp-check-row">
            <input id={id + i} type="checkbox" checked={checked.includes(i)} onChange={e => { setDownloaded(false); set(e.target.checked ? [...checked, i] : checked.filter(x => x !== i)); }}/>
            <span>{v}</span>
            <TextLinkSmall href={'/' + workflowSteps[i][5]}/>
          </label>)}
        </div>
      </div>
      {report ? <div className="sp-paper" aria-live="polite">
        <p className="sp-paper-title">AcademyOS school rollout report</p>
        {scopeLine && <p className="sp-paper-meta">{scopeLine}</p>}
        <p className="sp-paper-meta">Ready: {checked.length} of {readinessRows.length}</p>
        <ul>{readinessRows.map((v, i) => <li key={v} data-done={checked.includes(i)}><span aria-hidden="true">{checked.includes(i) ? '[x]' : '[ ]'}</span>{v}</li>)}</ul>
        <p className="sp-paper-head">Next steps</p>
        {nextSteps.length ? <ol>{nextSteps.map(step => <li key={step[0]}>{step[4]}</li>)}</ol> : <p>Your team is ready for a launch review.</p>}
        <button type="button" className="mh-btn" data-tone="primary" data-size="md" onClick={download}><Download size={16} aria-hidden="true"/><span>Download report</span></button>
        {downloaded && <small role="status">Report prepared for download.</small>}
      </div> : <div className="sp-gauge" aria-live="polite">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" className="sp-gauge-track"/><circle cx="60" cy="60" r="52" className="sp-gauge-fill" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - percent / 100)}/></svg>
        <strong>{percent}%</strong>
        <p>{checked.length} of {readinessRows.length} foundations ready</p>
        <p className="sp-gauge-next">{nextSteps[0]?.[4] || 'Your team is ready for a launch review.'}</p>
        <button type="button" className="mh-btn" data-tone="primary" data-size="md" onClick={download}><Download size={16} aria-hidden="true"/><span>Download report</span></button>
        {downloaded && <small role="status">Report prepared for download.</small>}
      </div>}
    </section>
    <ClosingBand title={report ? 'Take the report to your next team meeting.' : 'Turn the checklist into a rollout plan.'} body="We can review it with you on a short walkthrough call."/>
  </>;
}
function TextLinkSmall({href}: {href: string}) {
  return <Link href={href} className="sp-check-guide" aria-label="Read the guide" onClick={e => e.stopPropagation()}><ArrowRight size={15} aria-hidden="true"/></Link>;
}

/** Product modules overview used by the About page and product pages. */
export const productIndex = products.map(p => ({...p, visual: productVisuals[p.path.split('/')[1]], group: featureGroups.find(g => 'product/' + g.id === p.path)}));
