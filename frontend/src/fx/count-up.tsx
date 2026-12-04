'use client';

import { animate } from 'motion/react';
import { useRef, useEffect } from 'react';

import { reducedMotion } from './motion';

// ----------------------------------------------------------------------

/**
 * Animates a number from its previous value to `value`. Motion writes the formatted text
 * straight into the DOM node, so the animation causes no React re-renders.
 */
export function CountUp({ value, format, duration = 0.7 }: { value: number; format: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(reducedMotion() ? value : 0);
  // keep the latest formatter without restarting the animation when a parent passes a new function
  const fmt = useRef(format);
  fmt.current = format;

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (reducedMotion()) {
      node.textContent = fmt.current(value);
      from.current = value;
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        from.current = v;
        node.textContent = fmt.current(v);
      },
    });
    return () => controls.stop();
  }, [value, duration]);

  return <span ref={ref}>{format(from.current)}</span>;
}
