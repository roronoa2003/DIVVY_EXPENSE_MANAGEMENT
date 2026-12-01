'use client';

import type { ReactNode } from 'react';
import type { Variants } from 'motion/react';

import { m, useSpring, useScroll } from 'motion/react';

import TableRow from '@mui/material/TableRow';
import TableBody from '@mui/material/TableBody';

import { spring } from './motion';

// ----------------------------------------------------------------------
// Reusable Motion building blocks. Everything animates transform / opacity only (GPU-composited).

/** Thin brand-gradient bar at the top of the window that fills as you scroll (spring-smoothed). */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  return (
    <m.div
      aria-hidden
      style={{
        scaleX,
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 2000,
        transformOrigin: '0 50%',
        pointerEvents: 'none',
        backgroundImage: 'linear-gradient(90deg, var(--palette-primary-main), var(--palette-secondary-main), var(--palette-info-main))',
      }}
    />
  );
}

// ---------------------------------------------------------------------- tables

const bodyVariants: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.03 } } };
const rowVariants: Variants = {
  hidden: { opacity: 0, x: -14 },
  show: { opacity: 1, x: 0, transition: spring },
};

const MTableBody = m.create(TableBody);
const MTableRow = m.create(TableRow);

/** <TableBody> whose rows cascade in (spring). Re-runs when `animateKey` changes (page, filter, sort). */
export function MotionTableBody({ children, animateKey }: { children: ReactNode; animateKey: string | number }) {
  return (
    <MTableBody key={animateKey} variants={bodyVariants} initial="hidden" animate="show">
      {children}
    </MTableBody>
  );
}

/** A row inside <MotionTableBody>. */
export function MotionRow(props: React.ComponentProps<typeof MTableRow>) {
  return <MTableRow variants={rowVariants} {...props} />;
}

// ---------------------------------------------------------------------- misc

/** Fade/slide in the first time the element scrolls into view. */
export function Reveal({ children, delay = 0, y = 18 }: { children: ReactNode; delay?: number; y?: number }) {
  return (
    <m.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -8% 0px' }}
      transition={{ ...spring, delay }}
    >
      {children}
    </m.div>
  );
}

/** Spring scale-in (avatars, chips). */
export function Pop({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <m.span
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 22, delay }}
      style={{ display: 'inline-flex' }}
    >
      {children}
    </m.span>
  );
}

/** Progress bar that grows from 0 with a spring when it appears (transform-only). */
export function AnimatedBar({
  value,
  color,
  label,
  height = 8,
}: {
  value: number; // 0..100
  color: string; // CSS colour or var
  label: string;
  height?: number;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{ height, borderRadius: height, overflow: 'hidden', background: 'rgba(145,158,171,0.18)' }}
    >
      <m.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={{ type: 'spring', stiffness: 90, damping: 20, delay: 0.15 }}
        style={{ height: '100%', width: '100%', transformOrigin: '0 50%', borderRadius: height, background: color }}
      />
    </div>
  );
}

/** Wrap each direct child so they cascade in (dialog fields, list items). */
export function StaggerList({ children, gap = 0.045 }: { children: ReactNode[]; gap?: number }) {
  return (
    <m.div initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: 0.05 } } }} style={{ display: 'contents' }}>
      {children.map((child, i) => (
        <m.div key={i} variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: spring } }}>
          {child}
        </m.div>
      ))}
    </m.div>
  );
}
