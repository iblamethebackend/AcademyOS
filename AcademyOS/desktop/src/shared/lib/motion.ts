import type { CSSProperties } from 'react';
import type { Transition } from 'motion/react';

export const dashboardDuration = { fast: 150, base: 220, slow: 350 } as const;
export const dashboardEase = [0.22, 1, 0.36, 1] as const;
export const dashboardStagger = 0.05;

export const dashboardTransition = {
  fast: { duration: dashboardDuration.fast / 1000, ease: dashboardEase },
  base: { duration: dashboardDuration.base / 1000, ease: dashboardEase },
  slow: { duration: dashboardDuration.slow / 1000, ease: dashboardEase },
} satisfies Record<keyof typeof dashboardDuration, Transition>;

export const dashboardIndicator = {
  layout: { type: 'spring', stiffness: 400, damping: 32, mass: 0.64 },
  opacity: dashboardTransition.fast,
} satisfies Transition;

export const dashboardMotionStyles = {
  '--workspace-fast': `${dashboardDuration.fast}ms`,
  '--workspace-base': `${dashboardDuration.base}ms`,
  '--workspace-slow': `${dashboardDuration.slow}ms`,
  '--workspace-ease': `cubic-bezier(${dashboardEase.join(', ')})`,
} as CSSProperties;
