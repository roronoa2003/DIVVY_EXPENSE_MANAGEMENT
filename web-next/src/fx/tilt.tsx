'use client';

import type { ReactNode } from 'react';

import { useRef } from 'react';
import { m, useSpring, useTransform, useMotionValue } from 'motion/react';

import { reducedMotion } from './motion';

// ----------------------------------------------------------------------

/**
 * Spring-damped 3D tilt toward the pointer. Driven by motion values, so pointer moves
 * update the transform directly without re-rendering React.
 */
export function Tilt({ children, max = 6 }: { children: ReactNode; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 260, damping: 22, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 260, damping: 22, mass: 0.6 });
  const rotateY = useTransform(sx, [-0.5, 0.5], [-max, max]);
  const rotateX = useTransform(sy, [-0.5, 0.5], [max, -max]);

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || reducedMotion() || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const reset = () => {
    px.set(0);
    py.set(0);
  };

  return (
    <m.div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.985 }}
      style={{ height: '100%', rotateX, rotateY, transformPerspective: 900 }}
      className="fx-tilt"
    >
      {children}
    </m.div>
  );
}
