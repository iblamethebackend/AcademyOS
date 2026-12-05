// From Motion Primitives by ibelick. See public/third-party/motion-primitives-LICENSE.txt.
'use client';
import { type ReactNode, useRef } from 'react';
import {
  motion,
  useInView,
  type Variant,
  type Transition,
  type UseInViewOptions,
} from 'motion/react';

export type InViewProps = {
  children: ReactNode;
  className?: string;
  variants?: {
    hidden: Variant;
    visible: Variant;
  };
  transition?: Transition;
  viewOptions?: UseInViewOptions;
  once?: boolean;
  enabled?: boolean;
};

const defaultVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
};

export function InView({
  children,
  className,
  variants = defaultVariants,
  transition,
  viewOptions,
  once,
  enabled = true,
}: InViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { ...viewOptions, once, initial: !enabled });

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={enabled ? 'hidden' : false}
      animate={!enabled || isInView ? 'visible' : 'hidden'}

      variants={variants}
      transition={transition}
    >
      {children}
    </motion.div>
  );
}
