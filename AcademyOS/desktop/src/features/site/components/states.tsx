'use client';

import {AlertTriangle, SearchX, type LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';

type StateProps = {title: string; children?: ReactNode; action?: ReactNode; icon?: LucideIcon; heading?: 'h2' | 'h3'};

/** Empty state: one icon, a 17px title, one sentence, at most one action. */
export function SiteEmpty({title, children, action, icon: Icon = SearchX, heading: H = 'h3'}: StateProps) {
  return <div className="mh-state" role="status">
    <span className="mh-state-icon" aria-hidden="true"><Icon size={22} strokeWidth={2}/></span>
    <H>{title}</H>
    {children && <p>{children}</p>}
    {action}
  </div>;
}

export function SiteError({title, children, action, icon: Icon = AlertTriangle, heading: H = 'h2'}: StateProps) {
  return <div className="mh-state" data-tone="error" role="alert">
    <span className="mh-state-icon" aria-hidden="true"><Icon size={22} strokeWidth={2}/></span>
    <H>{title}</H>
    {children && <p>{children}</p>}
    {action}
  </div>;
}

/** Loading: a macOS spinner that only appears after 300ms so fast loads never flash. */
export function SiteLoading({label = 'Loading'}: {label?: string}) {
  return <div className="mh-state" data-delay="true" role="status" aria-live="polite">
    <span className="mh-spinner" aria-hidden="true"/>
    <span className="mh-sr">{label}</span>
  </div>;
}
