'use client';

import Link from 'next/link';
import {motion} from 'motion/react';
import {ArrowLeft, ArrowRight, ArrowUpRight, FileText, Search} from 'lucide-react';
import {useId, useState} from 'react';
import {featureStatusLabels, type LandingFeatureStatus} from '../landing/feature-catalog';
import {comparisons, guides, products, trustPages, workspaces, type MarketingPage} from '../landing/marketing-catalog';
import {trustPoints} from '../landing/home/content';
import {ActionLink, AppIcon, ClosingBand, PageIntro, ProductShot, Reveal, TextLink, Wallpaper, spring} from './primitives';
import {SiteEmpty} from './states';
import {appsFor, guideIcon, productVisuals, trustGroups, trustIcons, workspaceVisuals} from './visuals';

const home = {label: 'AcademyOS', href: '/'};
const statusTone: Record<LandingFeatureStatus, 'ok' | 'off' | 'info'> = {available: 'ok', planned: 'off', prototype: 'info'};

/* ---------- Product module ---------- */
export function ProductPage({page}: {page: MarketingPage}) {
  const id = useId();
  const slug = page.path.split('/')[1];
  const visual = productVisuals[slug];
  const apps = appsFor(page.path);
  const [filter, setFilter] = useState<LandingFeatureStatus | 'all'>('all');
  const states = (Object.keys(featureStatusLabels) as LandingFeatureStatus[]).filter(status => page.sections.some(item => item.status === status));
  const displayed = page.sections.filter(item => filter === 'all' || filter === item.status);
  const options: (LandingFeatureStatus | 'all')[] = ['all', ...states];
  return <>
    <section className="sp-product-hero" aria-labelledby={id + '-title'}>
      <Wallpaper/>
      <div className="mh-wrap sp-product-hero-grid" data-shot={Boolean(visual.shot)}>
        <div className="sp-product-hero-copy">
          <nav className="sp-crumbs" aria-label="Breadcrumb"><Link href="/">AcademyOS</Link><span aria-hidden="true">/</span><span aria-current="page">{page.label}</span></nav>
          <AppIcon module={visual} size={64}/>
          <motion.h1 id={id + '-title'} className="sp-title" initial={{opacity: 0, y: 14}} animate={{opacity: 1, y: 0}} transition={spring}>{page.title}</motion.h1>
          <p className="sp-lede">{page.summary}</p>
          <div className="mh-actions"><ActionLink href="/book-a-demo" arrow>Book a demo</ActionLink><ActionLink href="/platform/try-now" tone="glass">Try the sample school</ActionLink></div>
        </div>
        {visual.shot ? <motion.div className="sp-product-shot" initial={{opacity: 0, y: 40}} animate={{opacity: 1, y: 0}} transition={{type: 'spring', stiffness: 80, damping: 18, delay: .15}}>
          <ProductShot image={visual.shot.image} alt={visual.shot.alt} priority/>
        </motion.div> : apps.length > 0 && <ul className="sp-icon-cloud" aria-label="Apps in this area">
          {apps.map(app => <li key={app.name}><AppIcon module={app} size={68}/><span>{app.name}</span></li>)}
        </ul>}
      </div>
    </section>

    <section className="mh-section" aria-labelledby={id + '-modules'}>
      <div className="mh-wrap sp-ledger">
        <div className="sp-ledger-side">
          <h2 id={id + '-modules'} className="sp-h2">What’s in {page.label.toLowerCase()}.</h2>
          <p className="mh-lede">Every feature is labelled with what your school can use today and what is still on the roadmap.</p>
          <div className="mh-switcher" role="group" aria-label="Filter modules by availability">
            {options.map(option => <button key={option} type="button" className="mh-switcher-tab" aria-pressed={filter === option} onClick={() => setFilter(option)}>
              {filter === option && <motion.span layoutId={id + '-thumb'} className="mh-switcher-thumb" transition={spring}/>}
              <span className="mh-switcher-text">{option === 'all' ? 'All modules' : featureStatusLabels[option]}</span>
            </button>)}
          </div>
        </div>
        <ul className="sp-feature-list" aria-live="polite">
          {displayed.map(item => <li key={item.title}>
            <div><h3>{item.title}</h3><p>{item.body}</p></div>
            {item.status && <span className="mh-chip" data-tone={statusTone[item.status]}>{featureStatusLabels[item.status]}</span>}
          </li>)}
        </ul>
      </div>
    </section>

    {visual.shot && apps.length > 0 && <section className="mh-section" aria-labelledby={id + '-apps'}>
      <div className="mh-wrap">
        <h2 id={id + '-apps'} className="sp-h2 sp-center">Apps in this area</h2>
        <ul className="sp-app-row">{apps.map(app => <Reveal as="li" key={app.name} y={16}><AppIcon module={app} size={56}/><strong>{app.name}</strong><span>{app.summary}</span></Reveal>)}</ul>
      </div>
    </section>}

    <ModuleSwitcher current={page.path}/>
    <ClosingBand/>
  </>;
}

function ModuleSwitcher({current}: {current: string}) {
  return <nav className="mh-wrap sp-module-nav" aria-label="Product modules">
    <h2>Explore other modules</h2>
    <ul>{products.map(p => {
      const v = productVisuals[p.path.split('/')[1]];
      return <li key={p.path}><Link href={'/' + p.path} aria-current={p.path === current ? 'page' : undefined}><AppIcon module={v} size={32}/><span>{p.label}</span></Link></li>;
    })}</ul>
  </nav>;
}

/* ---------- Role workspace ---------- */
export function WorkspacePage({page}: {page: MarketingPage}) {
  const id = useId();
  const slug = page.path.split('/')[1];
  const visual = workspaceVisuals[slug];
  return <>
    <div className="mh-wrap sp-role">
      <div className="sp-role-head">
        <nav className="sp-role-switch mh-switcher" aria-label="Workspaces">
          {workspaces.map(w => <Link key={w.path} href={'/' + w.path} className="mh-switcher-tab" aria-current={w.path === page.path ? 'page' : undefined}>
            {w.path === page.path && <motion.span layoutId="sp-role-thumb" className="mh-switcher-thumb" transition={spring}/>}
            <span className="mh-switcher-text">{w.label}</span>
          </Link>)}
        </nav>
        <PageIntro title={page.title} lede={page.summary}>
          <p className="sp-role-status"><span className="mh-chip" data-tone={visual.status === 'available' ? 'ok' : 'off'}>{visual.status === 'available' ? 'School workspace' : 'Planned experience'}</span></p>
        </PageIntro>
      </div>
      {visual.shot && <motion.div className="sp-role-shot" initial={{opacity: 0, y: 40}} animate={{opacity: 1, y: 0}} transition={{type: 'spring', stiffness: 80, damping: 18, delay: .12}}>
        <ProductShot image={visual.shot.image} alt={visual.shot.alt} priority/>
      </motion.div>}
    </div>
    <section className="mh-section" aria-labelledby={id + '-flow'}>
      <div className="mh-wrap sp-flow">
        <div className="sp-flow-side">
          <h2 id={id + '-flow'} className="sp-h2">The {page.label.toLowerCase()} workflow.</h2>
          <a className="mh-btn" data-tone="glass" data-size="md" href={'/platform/preview/' + visual.preview}>Open the preview dashboard<ArrowUpRight size={16} aria-hidden="true"/></a>
        </div>
        <ol className="sp-flow-steps">
          {page.sections.map((step, index) => <Reveal as="li" key={step.title} y={18} delay={index * .05}>
            <span className="sp-flow-num" aria-hidden="true">{index + 1}</span>
            <div><h3 className="sp-h3">{step.title}</h3><p>{step.body}</p></div>
          </Reveal>)}
        </ol>
      </div>
    </section>
    <ClosingBand/>
  </>;
}

/* ---------- Searchable index (guides, comparisons) ---------- */
function useSearch(items: MarketingPage[]) {
  const [query, setQuery] = useState('');
  const matches = items.filter(item => (item.label + ' ' + item.title + ' ' + item.summary).toLowerCase().includes(query.trim().toLowerCase()));
  return {query, setQuery, matches};
}
function SearchBar({label, query, setQuery, count, total}: {label: string; query: string; setQuery: (v: string) => void; count: number; total: number}) {
  return <div className="sp-searchbar">
    <div className="mh-search"><Search size={17} aria-hidden="true"/><input className="mh-input" type="search" aria-label={'Search ' + label} placeholder={'Search ' + label} value={query} onChange={e => setQuery(e.target.value)}/></div>
    <span role="status" className="sp-count-label">{count} of {total} {label}</span>
  </div>;
}

export function GuidesIndex({page}: {page: MarketingPage}) {
  const {query, setQuery, matches} = useSearch(guides);
  return <>
    <div className="mh-wrap sp-narrow-head"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary} animate={false}/>
      <SearchBar label="guides" query={query} setQuery={setQuery} count={matches.length} total={guides.length}/></div>
    <section className="mh-wrap sp-guides" aria-label="Guides">
      {!!matches.length&&<ul className="sp-guide-list">
        {matches.map(item => <li key={item.path}>
          <Link href={'/' + item.path} className="sp-guide-row">
            <span className="resource-guide-icon" aria-hidden="true"><FileText size={17}/></span>
            <span className="sp-guide-copy"><span className="sp-guide-kicker">{item.label}</span><strong>{item.title}</strong><span>{item.summary}</span></span>
            <span className="sp-guide-meta">{item.sections.length} steps<ArrowRight size={16} aria-hidden="true"/></span>
          </Link>
        </li>)}
      </ul>}
      {!matches.length && <SiteEmpty title="No matching guides" action={<button type="button" className="mh-text-link" onClick={() => setQuery('')}>Clear search</button>}>Try a different word, such as campus or teacher.</SiteEmpty>}
    </section>
    <ClosingBand/>
  </>;
}

export function GuideArticle({page}: {page: MarketingPage}) {
  // Catalog entries are separate objects per lookup, so match by path rather than identity.
  const index = guides.findIndex(guide => guide.path === page.path);
  const prev = guides[index - 1], next = guides[index + 1];
  return <>
    <article className="mh-wrap sp-article">
      <header className="sp-article-head">
        <PageIntro crumbs={[home, {label: 'Field guides', href: '/blog'}, {label: page.label}]} title={page.title} lede={page.summary} size="md" animate={false}/>
        <p className="sp-article-meta"><AppIcon module={guideIcon} size={28}/>Field guide {index + 1} of {guides.length} · {page.sections.length} steps</p>
      </header>
      <div className="sp-article-grid">
        <nav className="sp-toc" aria-label="In this guide">
          <p>In this guide</p>
          <ol>{page.sections.map((s, i) => <li key={s.title}><a href={'#topic-' + (i + 1)}>{s.title}</a></li>)}</ol>
        </nav>
        <div className="sp-prose">
          {page.sections.map((s, i) => <section key={s.title} id={'topic-' + (i + 1)} aria-labelledby={'topic-' + (i + 1) + '-h'}>
            <h2 id={'topic-' + (i + 1) + '-h'}><span className="sp-step-num" aria-hidden="true">{i + 1}</span>{s.title}</h2>
            <p>{s.body}</p>
          </section>)}
        </div>
      </div>
      <nav className="sp-pager" aria-label="More guides">
        {prev ? <Link href={'/' + prev.path} rel="prev"><span><ArrowLeft size={15} aria-hidden="true"/>Previous guide</span><strong>{prev.title}</strong></Link> : <span/>}
        {next ? <Link href={'/' + next.path} rel="next" data-next="true"><span>Next guide<ArrowRight size={15} aria-hidden="true"/></span><strong>{next.title}</strong></Link> : <Link href="/blog" data-next="true"><span>All guides<ArrowRight size={15} aria-hidden="true"/></span><strong>Back to the field guide</strong></Link>}
      </nav>
    </article>
    <ClosingBand/>
  </>;
}

/* ---------- Comparisons ---------- */
export function CompareIndex({page}: {page: MarketingPage}) {
  const {query, setQuery, matches} = useSearch(comparisons);
  return <>
    <div className="mh-wrap sp-narrow-head"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary} animate={false}/>
      <SearchBar label="comparisons" query={query} setQuery={setQuery} count={matches.length} total={comparisons.length}/></div>
    <section className="mh-wrap" aria-label="Comparisons">
      {!!matches.length&&<div className="mh-group sp-compare-index">
        {matches.map(item => <Link key={item.path} href={'/' + item.path} className="mh-group-link sp-compare-row">
          <span className="sp-versus"><span>{item.comparison!.headings[0]}</span><small>vs</small><span>{item.comparison!.headings[1]}</span></span>
          <span className="sp-compare-q"><strong>{item.title}</strong><span>{item.summary}</span></span>
          <ArrowRight size={16} aria-hidden="true"/>
        </Link>)}
      </div>}
      {!matches.length && <SiteEmpty title="No matching comparisons" action={<button type="button" className="mh-text-link" onClick={() => setQuery('')}>Clear search</button>}>Try a tool name, such as spreadsheet.</SiteEmpty>}
    </section>
    <ClosingBand/>
  </>;
}

export function ComparePage({page}: {page: MarketingPage}) {
  const comparison = page.comparison!;
  const ours = /AcademyOS|Shared school workspace/.test(comparison.headings[0]);
  return <>
    <div className="mh-wrap sp-narrow-head"><PageIntro crumbs={[home, {label: 'Compare', href: '/compare'}, {label: page.label}]} title={page.title} lede={page.summary} animate={false}/></div>
    <section className="mh-wrap sp-compare" aria-label="How the work gets done">
      <table className="sp-table" data-ours={ours}>
        <caption className="mh-sr">School workflows compared across {comparison.headings.join(' and ')}</caption>
        <thead><tr><th scope="col">School workflow</th>{comparison.headings.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{comparison.rows.map(([task, left, right]) => <tr key={task}>
          <th scope="row">{task}</th>
          <td><span className="sp-cell-label" aria-hidden="true">{comparison.headings[0]}</span>{left}</td>
          <td><span className="sp-cell-label" aria-hidden="true">{comparison.headings[1]}</span>{right}</td>
        </tr>)}</tbody>
      </table>
      <nav className="sp-related" aria-label="Other comparisons">
        <h2>Other comparisons</h2>
        <ul>{comparisons.filter(c => c.path !== page.path).map(c => <li key={c.path}><TextLink href={'/' + c.path}>{c.title}</TextLink></li>)}</ul>
      </nav>
    </section>
    <ClosingBand/>
  </>;
}

/* ---------- Trust centre ---------- */
function TrustNav({current}: {current?: string}) {
  return <nav className="sp-docnav" aria-label="Trust Centre">
    <Link href="/legal" className="sp-docnav-home" aria-current={!current ? 'page' : undefined}>Trust Centre</Link>
    {trustGroups.map(group => <div key={group.label}>
      <p>{group.label}</p>
      <ul>{group.slugs.map(slug => {
        const topic = trustPages.find(t => t.path === slug)!;
        return <li key={slug}><Link href={'/' + slug} aria-current={slug === current ? 'page' : undefined}>{topic.label}</Link></li>;
      })}</ul>
    </div>)}
  </nav>;
}

export function TrustIndex({page}: {page: MarketingPage}) {
  const {query, setQuery, matches} = useSearch(trustPages);
  return <>
    <div className="mh-wrap sp-narrow-head"><PageIntro crumbs={[home, {label: page.label}]} title={page.title} lede={page.summary}/></div>
    <section className="mh-wrap sp-trust" aria-label="Trust topics">
      <div className="sp-trust-main">
        <SearchBar label="topics" query={query} setQuery={setQuery} count={matches.length} total={trustPages.length}/>
        {trustGroups.map(group => {
          const items = group.slugs.map(slug => matches.find(t => t.path === slug)).filter(Boolean) as MarketingPage[];
          if (!items.length) return null;
          return <section key={group.label} className="sp-trust-group" aria-label={group.label}>
            <h2 className="sp-faq-heading">{group.label}</h2>
            <ul className="mh-group">{items.map(item => <li key={item.path}><Link href={'/' + item.path} className="mh-group-link sp-trust-row">
              <AppIcon module={trustIcons[item.path]} size={30}/>
              <span><strong>{item.label}</strong><small>{item.summary}</small></span>
              <ArrowRight size={16} aria-hidden="true"/>
            </Link></li>)}</ul>
          </section>;
        })}
        {!matches.length && <SiteEmpty title="No matching topics" action={<button type="button" className="mh-text-link" onClick={() => setQuery('')}>Clear search</button>}>Try privacy, security or refunds.</SiteEmpty>}
      </div>
      <aside className="sp-trust-points" aria-label="How access works">
        <h2 className="sp-h3">How access works</h2>
        <dl>{trustPoints.map(point => <div key={point.title}><dt>{point.title}</dt><dd>{point.body}</dd></div>)}</dl>
      </aside>
    </section>
  </>;
}

export function TrustTopic({page}: {page: MarketingPage}) {
  const all = trustGroups.flatMap(g => g.slugs);
  const i = all.indexOf(page.path);
  const next = trustPages.find(t => t.path === all[i + 1]);
  return <div className="mh-wrap sp-doc">
    <TrustNav current={page.path}/>
    <article className="sp-doc-body">
      <PageIntro crumbs={[home, {label: 'Trust Centre', href: '/legal'}, {label: page.label}]} title={page.title} lede={page.summary} size="md"/>
      <div className="sp-prose">
        {page.sections.map((s, n) => <section key={s.title} id={'topic-' + (n + 1)} aria-labelledby={'topic-' + (n + 1) + '-h'}>
          <h2 id={'topic-' + (n + 1) + '-h'}>{s.title}</h2><p>{s.body}</p>
        </section>)}
      </div>
      <aside className="sp-callout" aria-label="Questions about this topic">
        <p><strong>Questions about this topic?</strong> Contact the team, or ask your school administrator about a specific record.</p>
        <TextLink href="/contact">Contact</TextLink>
      </aside>
      {next && <nav className="sp-pager" aria-label="Next topic"><span/><Link href={'/' + next.path} rel="next" data-next="true"><span>Next topic<ArrowRight size={15} aria-hidden="true"/></span><strong>{next.label}</strong></Link></nav>}
    </article>
    <nav className="sp-onpage" aria-label="On this page">
      <p>On this page</p>
      <ol>{page.sections.map((s, n) => <li key={s.title}><a href={'#topic-' + (n + 1)}>{s.title}</a></li>)}</ol>
    </nav>
  </div>;
}
