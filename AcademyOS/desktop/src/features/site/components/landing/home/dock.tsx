'use client';

import Link from 'next/link';
import {AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue} from 'motion/react';
import {ArrowRight} from 'lucide-react';
import {Fragment, useRef, useState} from 'react';
import {usePublicSettings} from '@/features/site/components/landing/marketing-shell';
import {dockModules, type Module} from './content';
import {AppIcon, Reveal, SectionHeading, spring} from '@/features/site/components/primitives';

const allModules = dockModules.flat();

export function ModuleDock() {
  const {paused} = usePublicSettings();
  const [selected, setSelected] = useState(0);
  const [bounce, setBounce] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const mouseX = useMotionValue(Number.POSITIVE_INFINITY);
  const current = allModules[selected];

  function choose(index: number) {
    setSelected(index);
    setBounce(value => value + 1);
  }

  let index = -1;
  return <section className="mh-section mh-dock-section" id="product" aria-labelledby="mh-dock-title">
    <div className="mh-wrap">
      <SectionHeading id="mh-dock-title" title="Every department, already in the Dock.">
        From admissions to the hostel, each module works on the same student, staff and fee records.
      </SectionHeading>

      <Reveal className="mh-dock-stage" y={40}>
        <div className="mh-dock" role="toolbar" aria-label="AcademyOS modules"
          onPointerMove={event => { if (!paused && event.pointerType === 'mouse') mouseX.set(event.clientX); }}
          onPointerLeave={() => mouseX.set(Number.POSITIVE_INFINITY)}>
          {dockModules.map((group, groupIndex) => <Fragment key={groupIndex}>
            {groupIndex > 0 && <span className="mh-dock-divider" aria-hidden="true"/>}
            {group.map(module => {
              index += 1;
              const itemIndex = index;
              return <DockItem key={module.name} module={module} mouseX={mouseX} active={itemIndex === selected}
                bounce={itemIndex === selected ? bounce : 0} onSelect={() => choose(itemIndex)}/>;
            })}
          </Fragment>)}
        </div>

        <ul className="mh-launchpad" aria-label="AcademyOS modules" data-expanded={expanded}>
          {allModules.map((module, itemIndex) => <li key={module.name}>
            <button type="button" className="mh-launchpad-item" aria-pressed={itemIndex === selected} onClick={() => choose(itemIndex)}>
              <AppIcon module={module} size={52}/>
              <span>{module.name}</span>
            </button>
          </li>)}
        </ul>
        <button type="button" className="mh-btn mh-launchpad-more" data-tone="glass" data-size="md" aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer modules' : `Show all ${allModules.length} modules`}</button>

        <div className="mh-dock-detail" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={current.name} className="mh-dock-card" initial={{opacity: 0, y: 10, scale: 0.98}}
              animate={{opacity: 1, y: 0, scale: 1}} exit={{opacity: 0, y: -6, scale: 0.98}} transition={spring}>
              <AppIcon module={current} size={44}/>
              <div>
                <h3>{current.name}</h3>
                <p>{current.summary}</p>
              </div>
              <Link href={current.href} className="mh-text-link">Explore<span className="mh-sr"> {current.name}</span><ArrowRight size={15} strokeWidth={2.2} aria-hidden="true"/></Link>
            </motion.div>
          </AnimatePresence>
        </div>
      </Reveal>
    </div>
  </section>;
}

function DockItem({module, mouseX, active, bounce, onSelect}: {
  module: Module; mouseX: MotionValue<number>; active: boolean; bounce: number; onSelect: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const distance = useTransform(mouseX, x => {
    const box = ref.current?.getBoundingClientRect();
    return box ? x - box.left - box.width / 2 : Number.POSITIVE_INFINITY;
  });
  const size = useSpring(useTransform(distance, [-150, 0, 150], [42, 72, 42], {clamp: true}), {mass: 0.1, stiffness: 180, damping: 15});

  return <motion.button ref={ref} type="button" className="mh-dock-item" style={{width: size, height: size}}
    aria-pressed={active} aria-label={module.name} onClick={onSelect}>
    <span className="mh-dock-tip" aria-hidden="true">{module.name}</span>
    <motion.span key={bounce} className="mh-dock-bounce" initial={false}
      animate={bounce ? {y: [0, -22, 0, -9, 0]} : {y: 0}} transition={{duration: 0.75, ease: 'easeOut'}}>
      <AppIcon module={module} size={42}/>
    </motion.span>
    {active && <motion.span layoutId="mh-dock-dot" className="mh-dock-dot" aria-hidden="true" transition={spring}/>}
  </motion.button>;
}
