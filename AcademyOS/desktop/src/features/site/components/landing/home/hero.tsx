'use client';

import Image from 'next/image';
import {AnimatePresence, motion, useInView, useScroll, useSpring, useTransform} from 'motion/react';
import {Check} from 'lucide-react';
import {useEffect, useId, useRef, useState, type KeyboardEvent} from 'react';
import {BrandMark} from '@/shared/ui/brand';
import {usePublicSettings} from '@/features/site/components/landing/marketing-shell';
import {links, roleViews} from './content';
import {ActionLink, Wallpaper, easeOut, spring} from '@/features/site/components/primitives';

const CYCLE_SECONDS = 7;
const headline = ['Run your whole school', 'from one window.'];

export function Hero() {
  const {paused} = usePublicSettings();
  useEffect(() => {
    // Signals that the homepage is interactive (used by scripts/qa/landing-check.mjs).
    document.documentElement.dataset.landingReady = 'true';
    return () => { delete document.documentElement.dataset.landingReady; };
  }, []);
  return <section className="mh-hero" aria-labelledby="mh-hero-title">
    <Wallpaper/>
    <div className="mh-hero-copy">
      <motion.p className="mh-hero-pill" initial={{opacity: 0, y: 12}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.05}}>
        <span className="mh-hero-pill-mark" aria-hidden="true"/>Built for CBSE and ICSE schools
      </motion.p>
      <h1 id="mh-hero-title" className="mh-hero-title">
        {headline.map((line, i) => <span className="mh-line-mask" key={line}>
          <motion.span className="mh-line" initial={paused ? false : {y: '105%'}} animate={{y: '0%'}}
            transition={{duration: 0.9, ease: easeOut, delay: 0.12 + i * 0.09}}>{line}</motion.span>
        </span>)}
      </h1>
      <motion.p className="mh-hero-sub" initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.32}}>
        Admissions, attendance, fees, payroll and parent updates on one connected record, for every campus and every role.
      </motion.p>
      <motion.div className="mh-hero-actions" initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.42}}>
        <ActionLink href={links.start} arrow>Get started</ActionLink>
        <ActionLink href={links.demo} tone="glass">Book a demo</ActionLink>
      </motion.div>
    </div>
    <HeroWindow/>
  </section>;
}

function HeroWindow() {
  const {theme, paused} = usePublicSettings();
  const id = useId();
  const stage = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [touched, setTouched] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [warm, setWarm] = useState(false);
  const inView = useInView(stage, {amount: 0.35});
  const {scrollYProgress} = useScroll({target: stage, offset: ['start end', 'center center']});
  const tilt = useSpring(useTransform(scrollYProgress, [0, 1], [16, 0]), {stiffness: 140, damping: 30});
  const scale = useSpring(useTransform(scrollYProgress, [0, 1], [0.93, 1]), {stiffness: 140, damping: 30});
  const role = roleViews[active];
  const cycling = !paused && !touched && inView;

  function select(index: number) {
    setTouched(true);
    setActive((index + roleViews.length) % roleViews.length);
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = {ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: roleViews.length - 1};
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = (keys[event.key] + roleViews.length) % roleViews.length;
    select(next);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  return <div className="mh-stage" ref={stage} onPointerEnter={() => setHovering(true)} onPointerLeave={() => setHovering(false)}>
    <motion.div className="mh-switcher-wrap" initial={{opacity: 0, y: 18}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.5}}>
      <span className="mh-switcher-label" id={`${id}-label`}>View as</span>
      <div className="mh-switcher" role="tablist" aria-labelledby={`${id}-label`} onKeyDown={onKey}>
        {roleViews.map((view, index) => {
          const selected = index === active;
          return <button key={view.id} type="button" role="tab" id={`${id}-tab-${view.id}`} aria-selected={selected}
            aria-controls={`${id}-panel`} tabIndex={selected ? 0 : -1} className="mh-switcher-tab" onClick={() => select(index)}>
            {selected && <motion.span layoutId={`${id}-thumb`} className="mh-switcher-thumb" transition={spring}/>}
            <span className="mh-switcher-text">{view.label}</span>
            {selected && cycling && <span key={view.id} className="mh-switcher-progress" aria-hidden="true"
              style={{animationDuration: `${CYCLE_SECONDS}s`, animationPlayState: hovering ? 'paused' : 'running'}}
              onAnimationEnd={() => setActive(current => (current + 1) % roleViews.length)}/>}
          </button>;
        })}
      </div>
    </motion.div>

    <motion.div className="mh-window-entry" initial={{opacity: 0, y: 90}} animate={{opacity: 1, y: 0}} transition={{type: 'spring', stiffness: 70, damping: 18, delay: 0.55}}>
      <motion.div className="mh-window-tilt" style={paused ? undefined : {rotateX: tilt, scale}}>
        <div className="mh-window" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${role.id}`}>
          {roleViews.map((view, index) => {
            const show = index === active;
            if (!show && !warm) return null;
            return <div className="mh-window-shot" data-active={show} key={view.id} aria-hidden={!show}>
              {(['light', 'dark'] as const).map(mode => <Image key={mode} className="mh-window-img" data-mode={mode}
                src={`/images/landing/product/${view.image}-${mode}.webp`} alt={show && mode === theme ? view.alt : ''}
                width={2400} height={1487} sizes="(min-width: 1320px) 1180px, 94vw"
                loading={index === 0 && mode === 'light' ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'low'}
                onLoad={index === 0 ? () => setWarm(true) : undefined}/>)}
            </div>;
          })}
          <span className="mh-window-sheen" aria-hidden="true"/>
        </div>
      </motion.div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={role.id + '-note'} className="mh-notice" role="status"
          initial={{opacity: 0, x: 48, scale: 0.96}} animate={{opacity: 1, x: 0, scale: 1}} exit={{opacity: 0, x: 24, scale: 0.98}}
          transition={{...spring, delay: 0.08}}>
          <span className="mh-notice-icon" aria-hidden="true"><BrandMark/></span>
          <span className="mh-notice-body">
            <span className="mh-notice-meta"><strong>{role.notice.app}</strong><span>now</span></span>
            <strong className="mh-notice-title">{role.notice.title}</strong>
            <span className="mh-notice-text">{role.notice.body}</span>
          </span>
        </motion.div>
      </AnimatePresence>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={role.id + '-menu'} className="mh-menu mh-hero-menu" aria-hidden="true"
          initial={{opacity: 0, scale: 0.9, y: -6}} animate={{opacity: 1, scale: 1, y: 0}} exit={{opacity: 0, scale: 0.96}}
          transition={{...spring, delay: 0.16}}>
          <span className="mh-menu-title">{role.menu.title}</span>
          {role.menu.items.map(item => <span className="mh-menu-item" key={item.label}>
            <span className="mh-menu-check">{item.checked && <Check size={13} strokeWidth={2.6}/>}</span>{item.label}
          </span>)}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  </div>;
}
