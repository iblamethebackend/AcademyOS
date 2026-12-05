'use client';

import Link from 'next/link';
import Image from 'next/image';
import {motion, type HTMLMotionProps} from 'motion/react';
import {ArrowRight, ChevronRight, type LucideIcon} from 'lucide-react';
import type {CSSProperties, ReactNode} from 'react';

export const spring = {type: 'spring', stiffness: 170, damping: 26, mass: 1} as const;
export const softSpring = {type: 'spring', stiffness: 110, damping: 22, mass: 1} as const;
export const easeOut = [0.22, 1, 0.36, 1] as const;

/** Fades content up once as it enters the viewport. MotionConfig turns the travel off for reduced motion. */
export function Reveal({children, delay = 0, y = 28, className, as = 'div', ...rest}: {
  children: ReactNode; delay?: number; y?: number; className?: string; as?: 'div' | 'li' | 'article' | 'header' | 'section';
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

export function TextLink({href, children, className = ''}: {href: string; children: ReactNode; className?: string}) {
  return <Link href={href} className={`mh-text-link ${className}`}>{children}<ArrowRight size={15} strokeWidth={2.2} aria-hidden="true"/></Link>;
}

export type AppIconSpec = {icon: LucideIcon; tint: readonly [string, string] | [string, string]};

/** macOS-style app icon: a squircle with a vertical gradient and a white glyph. */
export function AppIcon({module, size = 48, className = ''}: {module: AppIconSpec; size?: number; className?: string}) {
  const Icon = module.icon;
  return <span className={`mh-app-icon ${className}`} aria-hidden="true"
    style={{'--icon-a': module.tint[0], '--icon-b': module.tint[1], '--icon-size': `${size}px`} as CSSProperties}>
    <Icon strokeWidth={1.9}/>
  </span>;
}

/** Sequoia-inspired wallpaper: soft colour fields that drift slowly. Pure CSS. Use at most once per page. */
export function Wallpaper({variant = 'hero'}: {variant?: 'hero' | 'panel'}) {
  return <div className="mh-wallpaper" data-variant={variant} aria-hidden="true">
    <span className="mh-wp-field mh-wp-a"/>
    <span className="mh-wp-field mh-wp-b"/>
    <span className="mh-wp-field mh-wp-c"/>
    <span className="mh-wp-field mh-wp-d"/>
    <span className="mh-wp-ribbon"/>
  </div>;
}

/** A real dashboard capture (light and dark) from /platform/preview, framed like a window. */
export function ProductShot({image, alt, priority = false, className = ''}: {image: string; alt: string; priority?: boolean; className?: string}) {
  return <div className={`mh-shot ${className}`}>
    {(['light', 'dark'] as const).map(mode => <Image key={mode} data-mode={mode} src={`/images/landing/product/${image}-${mode}.webp`}
      alt={mode === 'light' ? alt : ''} width={2400} height={1487} sizes="(min-width: 1240px) 720px, 94vw"
      priority={priority && mode === 'light'}/>)}
  </div>;
}

export type Crumb = {label: string; href?: string};
export function Breadcrumbs({items}: {items: Crumb[]}) {
  return <nav className="sp-crumbs" aria-label="Breadcrumb">
    {items.map((item, index) => <span key={item.label} style={{display: 'contents'}}>
      {index > 0 && <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true"/>}
      {item.href ? <Link href={item.href}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
    </span>)}
  </nav>;
}

/** Inner-page introduction: breadcrumbs, one h1, one lede and at most two actions. */
export function PageIntro({crumbs, title, lede, children, size = 'lg', className = '', animate = true}: {
  crumbs?: Crumb[]; title: ReactNode; lede?: ReactNode; children?: ReactNode; size?: 'lg' | 'md'; className?: string; animate?:boolean;
}) {
  const titleClass = 'sp-title' + (size === 'md' ? ' sp-title-md' : '');
  return <header className={`sp-intro ${className}`}>
    {crumbs && <Breadcrumbs items={crumbs}/>}
    {animate?<motion.h1 className={titleClass} initial={{opacity: 0, y: 14}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.04}}>{title}</motion.h1>:<h1 className={titleClass}>{title}</h1>}
    {lede && (animate?<motion.p className="sp-lede" initial={{opacity: 0, y: 14}} animate={{opacity: 1, y: 0}} transition={{...spring, delay: 0.12}}>{lede}</motion.p>:<p className="sp-lede">{lede}</p>)}
    {children}
  </header>;
}

/** Compact closing band for inner pages: one sentence and the two site-wide actions. */
export function ClosingBand({title = 'See your school on AcademyOS.', body = 'We walk through your campuses, roles and fee structure, then plan the rollout with you.'}: {title?: string; body?: string}) {
  return <section className="mh-wrap sp-closing" aria-labelledby="sp-closing-title">
    <Reveal className="sp-closing-inner" y={16}>
      <div><h2 id="sp-closing-title">{title}</h2><p>{body}</p></div>
      <div className="mh-actions">
        <ActionLink href="/book-a-demo" size="md" arrow>Book a demo</ActionLink>
        <ActionLink href="/platform/try-now" size="md" tone="glass">Try the sample school</ActionLink>
      </div>
    </Reveal>
  </section>;
}
