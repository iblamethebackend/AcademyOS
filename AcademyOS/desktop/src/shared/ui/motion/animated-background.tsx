// From Motion Primitives by ibelick. See public/third-party/motion-primitives-LICENSE.txt.
'use client';
import { cn } from '@/shared/lib/utils';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import {
  Children,
  cloneElement,
  type HTMLAttributes,
  type ReactElement,
  useState,
  useId,
} from 'react';

type BackgroundItem = ReactElement<HTMLAttributes<HTMLElement> & { 'data-id'?: string }>;

export type AnimatedBackgroundProps = {
  children: BackgroundItem[];
  value?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  value,
  transition,
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const uniqueId = useId();
  const activeId = hoveredId ?? value;
  return Children.map(children, (child) => {
    const id = child.props['data-id'];

    const interactionProps = enableHover
      ? {
          onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
            child.props.onPointerEnter?.(event);
            if (event.pointerType === 'mouse' && id) setHoveredId(id);
          },
          onPointerLeave: (event: React.PointerEvent<HTMLElement>) => {
            child.props.onPointerLeave?.(event);
            setHoveredId(null);
          },
        }
      : {};

    return cloneElement(
      child,
      {
        className: cn('workspace-highlight-item', child.props.className),
        ...interactionProps,
      },
      <>
        <AnimatePresence initial={false}>
          {id && activeId === id && (
            <motion.span
              layoutId={`background-${uniqueId}`}
              className="workspace-highlight"
              aria-hidden="true"
              transition={transition}
              initial={{ opacity: id === value ? 1 : 0 }}
              animate={{
                opacity: 1,
              }}
              exit={{
                opacity: 0,
              }}
            />
          )}
        </AnimatePresence>
        {child.props.children}
      </>
    );
  });
}
