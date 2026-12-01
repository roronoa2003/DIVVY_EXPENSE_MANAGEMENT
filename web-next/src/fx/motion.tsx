'use client';

import type { ReactNode } from 'react';
import type { Variants, Transition } from 'motion/react';

import { m, LazyMotion, MotionConfig } from 'motion/react';

// ----------------------------------------------------------------------

/** True when motion should be skipped: OS "reduce motion" setting, or unit tests. */
export function reducedMotion() {
  if (process.env.NODE_ENV === 'test') return true;
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Shared spring: quick, no overshoot wobble. */
export const spring: Transition = { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 };

// domMax (incl. layout / layoutId animations) is fetched after first paint instead of blocking startup.
const loadFeatures = () => import('./motion-features').then((mod) => mod.default);

/**
 * App-wide Motion setup.
 * - LazyMotion + `m.*` components: only the features we use are bundled (strict mode forbids `motion.*`).
 * - domMax: includes layout / layoutId animations (sliding nav + palette highlights), loaded async.
 * - reducedMotion="user": honours the OS setting; tests run with animations off.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion={process.env.NODE_ENV === 'test' ? 'always' : 'user'} transition={spring}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

// ---------------------------------------------------------------------- page + stagger

const pageVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { ...spring, staggerChildren: 0.045, delayChildren: 0.02 } },
};
const itemVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.985 },
  show: { opacity: 1, y: 0, scale: 1, transition: spring },
};

/** Page container: fades/slides in, then cascades any <StaggerItem> descendants. */
export function PageMotion({ children, motionKey }: { children: ReactNode; motionKey: string }) {
  return (
    <m.div key={motionKey} variants={pageVariants} initial="hidden" animate="show">
      {children}
    </m.div>
  );
}

/** One cascading item inside <PageMotion>. Fills its grid cell. */
export function StaggerItem({ children }: { children: ReactNode }) {
  return (
    <m.div variants={itemVariants} style={{ height: '100%' }}>
      {children}
    </m.div>
  );
}
