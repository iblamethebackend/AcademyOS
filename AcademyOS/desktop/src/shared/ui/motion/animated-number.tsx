// From Motion Primitives by ibelick. See public/third-party/motion-primitives-LICENSE.txt.
'use client';
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from 'motion/react';
import { useEffect } from 'react';

export type AnimatedNumberProps = {
  value: number;
  initialValue: number;
  transition: Transition;
  format: (value: number) => string;
};

export function AnimatedNumber({
  value,
  initialValue,
  transition,
  format,
}: AnimatedNumberProps) {
  const reduced = useReducedMotion();
  const count = useMotionValue(initialValue);
  const display = useTransform(count, (current) => format(Math.round(current)));

  useEffect(() => {
    if (reduced) {
      count.set(value);
      return;
    }
    if (count.get() === value) return;
    const tween = animate(count, value, transition);
    return () => tween.stop();
  }, [count, reduced, transition, value]);

  return (
    <motion.span aria-hidden="true">{display}</motion.span>
  );
}
