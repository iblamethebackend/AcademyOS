'use client';

import { animate } from 'motion';
import { useEffect, useRef } from 'react';

const number = new Intl.NumberFormat('en-IN');

export function AnimatedCount({ value }: { value: number }) {
  const display = useRef<HTMLSpanElement>(null);
  const previous = useRef(0);

  useEffect(() => {
    const element = display.current;
    const start = previous.current;
    previous.current = value;
    if (!element || start === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = animate(start, value, {
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: latest => { element.textContent = number.format(Math.round(latest)); },
    });
    return () => animation.stop();
  }, [value]);

  return <><span className="summary-sr-only">{number.format(value)}</span><span ref={display} aria-hidden="true">{number.format(value)}</span></>;
}
