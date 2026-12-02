'use client';

import Link from 'next/link';
import {motion, type HTMLMotionProps} from 'motion/react';
import {ArrowRight} from 'lucide-react';
import type {CSSProperties, ReactNode} from 'react';
import type {Module} from './content';

export const spring = {type: 'spring', stiffness: 170, damping: 26, mass: 1} as const;
export const softSpring = {type: 'spring', stiffness: 110, damping: 22, mass: 1} as const;
export const easeOut = [0.22, 1, 0.36, 1] as const;

/** Fades content up once as it enters the viewport. MotionConfig turns the travel off for reduced motion. */
export function Reveal({children, delay = 0, y = 28, className, as = 'div', ...rest}: {
  children: ReactNode; delay?: number; y?: number; className?: string; as?: 'div' | 'li' | 'article' | 'header';
} & Omit<HTMLMotionProps<'div'>, 'children'>) {
  const Component = motion[as] as typeof motion.div;
  return <Component className={className} initial={{opacity: 0, y}} whileInView={{opacity: 1, y: 0}}
    viewport={{once: true, amount: 0.2}} transition={{...softSpring, delay}} {...rest}>{children}</Component>;
}

export function SectionHeading({id, title, children, align = 'center', eyebrow}: {
  id: string; title: ReactNode; children?: ReactNode; align?: 'center' | 'start'; eyebrow?: string;
}) {
  return <Reveal as="header" className="mh-heading" data-align={align}>
    {eyebrow && <p className="mh-eyebrow">{eyebrow}</p>}
    <h2 id={id}>{title}</h2>
    {children && <p className="mh-lede">{children}</p>}
  </Reveal>;
}

export function ActionLink({href, children, tone = 'primary', size = 'lg', arrow = false, className = ''}: {
  href: string; children: ReactNode; tone?: 'primary' | 'glass' | 'plain'; size?: 'md' | 'lg'; arrow?: boolean; className?: string;
}) {
  return <Link href={href} className={`mh-btn ${className}`} data-tone={tone} data-size={size}>
    <span>{children}</span>{arrow && <ArrowRight size={17} strokeWidth={2.2} aria-hidden="true"/>}
  </Link>;
}

/** macOS-style app icon: a squircle with a vertical gradient and a white glyph. */
export function AppIcon({module, size = 48, className = ''}: {module: Pick<Module, 'icon' | 'tint'>; size?: number; className?: string}) {
  const Icon = module.icon;
  return <span className={`mh-app-icon ${className}`} aria-hidden="true"
    style={{'--icon-a': module.tint[0], '--icon-b': module.tint[1], '--icon-size': `${size}px`} as CSSProperties}>
    <Icon strokeWidth={1.9}/>
  </span>;
}

/** Sequoia-inspired wallpaper: soft colour fields that drift slowly. Pure CSS so it never blocks the main thread. */
export function Wallpaper({variant = 'hero'}: {variant?: 'hero' | 'panel'}) {
  return <div className="mh-wallpaper" data-variant={variant} aria-hidden="true">
    <span className="mh-wp-field mh-wp-a"/>
    <span className="mh-wp-field mh-wp-b"/>
    <span className="mh-wp-field mh-wp-c"/>
    <span className="mh-wp-field mh-wp-d"/>
    <span className="mh-wp-ribbon"/>
  </div>;
}
