'use client';

import {AnimatePresence, motion, useMotionValueEvent, useScroll} from 'motion/react';
import {Check} from 'lucide-react';
import {useEffect, useId, useRef, useState} from 'react';
import {TrafficLights} from '@/shared/ui/mac-chrome';
import {usePublicSettings} from '@/features/site/components/landing/marketing-shell';
import {steps} from './content';
import {Reveal, SectionHeading, spring} from '@/features/site/components/primitives';

export function SetupSteps() {
  const {paused} = usePublicSettings();
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [driven, setDriven] = useState(false);
  const [touched, setTouched] = useState(false);
  const [compact, setCompact] = useState(false);
  // Steps advance as the window passes through the middle of the viewport. No pinning, so no empty scroll track.
  const {scrollYProgress} = useScroll({target: section, offset: ['start 0.7', 'end 0.55']});

  useEffect(() => {
    const query = matchMedia('(min-width: 960px)');
    const sync = () => setDriven(query.matches && !paused);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [paused]);

  useMotionValueEvent(scrollYProgress, 'change', value => {
    if (!driven || touched) return;
    const next = Math.min(steps.length - 1, Math.max(0, Math.floor(value * steps.length * 0.999)));
    setActive(current => current === next ? current : next);
  });

  function go(index: number) {
    setTouched(true);
    setActive(index);
  }

  const step = steps[active];
  return <section ref={section} className="mh-steps-section" id="how-it-works" aria-labelledby="mh-steps-title">
      <div className="mh-wrap mh-steps-layout">
        <SectionHeading id="mh-steps-title" align="start" eyebrow="How it works" title="Up and running in four steps.">
          We set up the structure with you, check your data and walk each team through their workspace.
        </SectionHeading>

        <Reveal className="mh-assistant" y={40} data-compact={compact}>
          <div className="mh-assistant-bar">
            <TrafficLights closeLabel="Back to the first step" onClose={() => go(0)}
              minimizeLabel={compact ? 'Show the step list' : 'Hide the step list'} onMinimize={() => setCompact(value => !value)}/>
            <span className="mh-assistant-title">Setup Assistant</span>
          </div>
          <div className="mh-assistant-body">
            <ol className="mh-assistant-steps" role="tablist" aria-label="Setup steps" aria-orientation="vertical">
              {steps.map((item, index) => {
                const state = index < active ? 'done' : index === active ? 'current' : 'next';
                return <li key={item.title} role="presentation">
                  <button type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={index === active} aria-controls={`${id}-panel`}
                    tabIndex={index === active ? 0 : -1} className="mh-assistant-step" data-state={state} onClick={() => go(index)}
                    onKeyDown={event => {
                      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                      event.preventDefault();
                      const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + steps.length) % steps.length;
                      go(next);
                      (event.currentTarget.closest('ol')?.querySelectorAll('button')[next] as HTMLButtonElement | undefined)?.focus();
                    }}>
                    <span className="mh-assistant-dot" aria-hidden="true">
                      {state === 'done' ? <Check size={11} strokeWidth={3.4}/> : null}
                    </span>
                    <span>{item.title}</span>
                    {index === active && <motion.span layoutId={`${id}-sel`} className="mh-assistant-sel" transition={spring}/>}
                  </button>
                </li>;
              })}
            </ol>
            <div className="mh-assistant-pane" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={step.title} initial={{opacity: 0, x: 24}} animate={{opacity: 1, x: 0}} exit={{opacity: 0, x: -16}} transition={spring}>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  <ul className="mh-checklist">
                    {step.items.map((item, index) => <motion.li key={item} initial={{opacity: 0, y: 8}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.12 + index * 0.08}}>
                      <motion.span className="mh-check" initial={{scale: 0}} animate={{scale: 1}} transition={{...spring, delay: 0.25 + index * 0.08}} aria-hidden="true"><Check size={12} strokeWidth={3.2}/></motion.span>
                      {item}
                    </motion.li>)}
                  </ul>
                  <div className="mh-assistant-nav">
                    <button type="button" className="mh-btn" data-tone="glass" data-size="md" disabled={active === 0} onClick={() => go(active - 1)}>Back</button>
                    <button type="button" className="mh-btn" data-tone="primary" data-size="md" disabled={active === steps.length - 1} onClick={() => go(active + 1)}>Continue</button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </Reveal>
      </div>
  </section>;
}
