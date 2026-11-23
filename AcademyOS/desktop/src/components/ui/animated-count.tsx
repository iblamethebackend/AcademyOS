'use client';

import { dashboardTransition } from '@/lib/motion';
import { AnimatedNumber } from '../motion-primitives/animated-number';

const number = new Intl.NumberFormat('en-IN');

export function AnimatedCount({ value, fromZero = false }: { value: number; fromZero?: boolean }) {
  return (
    <span className="workspace-number">
      <span className="workspace-number-size" aria-hidden="true">{number.format(value)}</span>
      <span className="summary-sr-only">{number.format(value)}</span>
      <AnimatedNumber value={value} initialValue={fromZero ? 0 : value} transition={dashboardTransition.base} format={number.format}/>
    </span>
  );
}
