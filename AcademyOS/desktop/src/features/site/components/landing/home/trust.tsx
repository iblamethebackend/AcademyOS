'use client';

import Link from 'next/link';
import {AnimatePresence, motion} from 'motion/react';
import {ArrowUpRight, Building2, FileCheck2, KeyRound, LockKeyhole, ShieldCheck, type LucideIcon} from 'lucide-react';
import {useId, useState} from 'react';
import {TrafficLights} from '@/shared/ui/mac-chrome';
import {trustPoints} from './content';
import {Reveal, SectionHeading, spring} from '@/features/site/components/primitives';

type Row = {label: string; value: string; tone?: 'ok' | 'lock' | 'off'; href?: string};
const panes: {icon: LucideIcon; tint: [string, string]; rows: Row[]}[] = [
  {icon: KeyRound, tint: ['#7d7aff', '#5856d6'], rows: [
    {label: 'Class teacher · grades', value: 'Own classes', tone: 'ok'},
    {label: 'Finance · student ledgers', value: 'Allowed', tone: 'ok'},
    {label: 'Counsellor · case notes', value: 'Explicit grant', tone: 'lock'},
    {label: 'Parent · other children', value: 'No access', tone: 'off'},
  ]},
  {icon: Building2, tint: ['#64d2ff', '#0a84ff'], rows: [
    {label: 'Main campus', value: 'Assigned', tone: 'ok'},
    {label: 'Junior campus', value: 'Assigned', tone: 'ok'},
    {label: 'Senior campus', value: 'No access', tone: 'off'},
  ]},
  {icon: LockKeyhole, tint: ['#30d158', '#248a3d'], rows: [
    {label: 'Invitation', value: 'Verified work email', tone: 'ok'},
    {label: 'School membership', value: 'Checked at sign-in', tone: 'ok'},
    {label: 'Inactive session', value: 'Ends after 3 days', tone: 'lock'},
  ]},
  {icon: FileCheck2, tint: ['#ffb340', '#ff9500'], rows: [
    {label: 'DPDP data requests', value: 'Read the process', href: '/dpdp'},
    {label: 'Data processing agreement', value: 'Review the DPA', href: '/dpa'},
    {label: 'Security overview', value: 'How sign-in works', href: '/security'},
    {label: 'AI transparency', value: 'Our disclosures', href: '/ai-transparency'},
  ]},
];

export function TrustSection() {
  const id = useId();
  const [active, setActive] = useState(0);
  const [narrow, setNarrow] = useState(false);
  const point = trustPoints[active];
  const pane = panes[active];
  const Icon = pane.icon;

  return <section className="mh-section mh-trust-section" id="security" aria-labelledby="mh-trust-title">
    <div className="mh-wrap">
      <SectionHeading id="mh-trust-title" title="Sensitive records stay with the right people.">
        Built for the realities of a school: minors’ data, confidential counselling notes and staff payroll.
      </SectionHeading>

      <Reveal className="mh-settings" y={40} data-narrow={narrow}>
        <aside className="mh-settings-side">
          <div className="mh-settings-lights">
            <TrafficLights closeLabel="Show the first topic" onClose={() => setActive(0)}
              minimizeLabel={narrow ? 'Show the topic list' : 'Hide the topic list'} onMinimize={() => setNarrow(value => !value)}/>
          </div>
          <div className="mh-settings-list" role="tablist" aria-label="Security topics" aria-orientation="vertical">
            {trustPoints.map((item, index) => {
              const ItemIcon = panes[index].icon;
              return <button key={item.title} type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={index === active}
                aria-controls={`${id}-panel`} tabIndex={index === active ? 0 : -1} className="mh-settings-item" onClick={() => setActive(index)}
                onKeyDown={event => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + trustPoints.length) % trustPoints.length;
                  setActive(next);
                  (event.currentTarget.parentElement?.querySelectorAll('button')[next] as HTMLButtonElement | undefined)?.focus();
                }}>
                {index === active && <motion.span layoutId={`${id}-sel`} className="mh-settings-sel" transition={spring}/>}
                <span className="mh-settings-glyph" style={{background: `linear-gradient(180deg, ${panes[index].tint[0]}, ${panes[index].tint[1]})`}} aria-hidden="true"><ItemIcon size={13} strokeWidth={2.4}/></span>
                <span className="mh-settings-label">{item.title}</span>
              </button>;
            })}
          </div>
        </aside>
        <div className="mh-settings-pane" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`}>
          <div className="mh-settings-toolbar"><ShieldCheck size={15} aria-hidden="true"/>Privacy &amp; Security</div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={point.title} className="mh-settings-content" initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: -6}} transition={spring}>
              <div className="mh-settings-hero">
                <span className="mh-settings-bigicon" style={{background: `linear-gradient(180deg, ${pane.tint[0]}, ${pane.tint[1]})`}} aria-hidden="true"><Icon size={26} strokeWidth={2}/></span>
                <div><h3>{point.title}</h3><p>{point.body}</p></div>
              </div>
              <ul className="mh-group">
                {pane.rows.map((row, index) => <motion.li key={row.label} initial={{opacity: 0}} animate={{opacity: 1}} transition={{delay: 0.08 + index * 0.05}}>
                  {row.href ? <Link href={row.href} className="mh-group-row mh-group-link">
                    <span>{row.label}</span><span className="mh-group-value">{row.value}<ArrowUpRight size={14} aria-hidden="true"/></span>
                  </Link> : <div className="mh-group-row">
                    <span>{row.label}</span><span className="mh-chip" data-tone={row.tone}>{row.value}</span>
                  </div>}
                </motion.li>)}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
      </Reveal>
      <p className="mh-trust-foot">Reviewing AcademyOS for procurement? <Link href="/legal" className="mh-text-link">Start with the Trust Centre<ArrowUpRight size={14} aria-hidden="true"/></Link></p>
    </div>
  </section>;
}
