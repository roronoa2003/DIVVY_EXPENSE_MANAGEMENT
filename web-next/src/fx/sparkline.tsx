'use client';

import { useRef, useState } from 'react';
import { m, AnimatePresence } from 'motion/react';

import Box from '@mui/material/Box';

// ----------------------------------------------------------------------

type Props = {
  data: number[];
  color: string;
  label: string;
  /** x-axis labels, one per value (months, member names, …) */
  categories?: string[];
  format?: (n: number) => string;
};

/**
 * Lightweight interactive SVG sparkline (replaces a full ApexCharts instance per stat card).
 * Hover / touch / arrow keys show the nearest point with its label and value.
 */
export function Sparkline({ data, color, label, categories = [], format = (n) => String(n) }: Props) {
  const W = 84;
  const H = 56;
  const pad = 6;
  const values = data.length >= 2 ? data : [data[0] ?? 0, data[0] ?? 0];
  const cats = data.length >= 2 ? categories : [categories[0] ?? '', categories[0] ?? ''];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [
    pad + (i * (W - pad * 2)) / (values.length - 1),
    H - pad - ((v - min) / span) * (H - pad * 2),
  ]);
  const d = pts.reduce((acc, [x, y], i, a) => {
    if (i === 0) return `M${x},${y}`;
    const [x0, y0] = a[i - 2] ?? a[i - 1];
    const [x1, y1] = a[i - 1];
    const [x3, y3] = a[i + 1] ?? [x, y];
    const c1 = [x1 + (x - x0) / 6, y1 + (y - y0) / 6];
    const c2 = [x - (x3 - x1) / 6, y - (y3 - y1) / 6];
    return `${acc} C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  }, '');

  const ref = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const pick = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach(([px], i) => {
      if (Math.abs(px - x) < Math.abs(pts[best][0] - x)) best = i;
    });
    setActive(best);
  };

  const point = active === null ? null : pts[active];
  // the label keeps showing the last point while it animates out
  const last = useRef(0);
  if (active !== null) last.current = active;
  const shown = active ?? last.current;

  return (
    <Box sx={{ position: 'relative', width: W, height: H, flexShrink: 0 }}>
      <Box
        ref={ref}
        component="svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        tabIndex={0}
        aria-label={label}
        onPointerMove={(e: React.PointerEvent) => pick(e.clientX)}
        onPointerDown={(e: React.PointerEvent) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key === 'ArrowRight') setActive((a) => Math.min(values.length - 1, (a ?? -1) + 1));
          if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? values.length) - 1));
        }}
        sx={{ width: W, height: H, overflow: 'visible', cursor: 'crosshair', outline: 'none', touchAction: 'pan-y' }}
      >
        <path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        {point && (
          <>
            <line x1={point[0]} x2={point[0]} y1={0} y2={H} stroke={color} strokeOpacity={0.25} strokeDasharray="2 2" />
            <circle cx={point[0]} cy={point[1]} r={4} fill={color} stroke="#fff" strokeWidth={1.5} />
          </>
        )}
        {/* invisible hit area so the whole box responds, not just the thin line */}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </Box>
      <AnimatePresence>
      {active !== null && (
        <Box
          key="tip"
          component={m.div}
          initial={{ opacity: 0, y: 4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.96, transition: { duration: 0.12 } }}
          role="tooltip"
          sx={{
            position: 'absolute',
            right: 0,
            bottom: H + 6,
            px: 1,
            py: 0.5,
            borderRadius: 1,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            typography: 'caption',
            fontWeight: 'fontWeightSemiBold',
            color: 'common.white',
            bgcolor: 'grey.800',
            boxShadow: 3,
            zIndex: 2,
          }}
        >
          {cats[shown] ? `${cats[shown]}: ` : ''}
          {format(values[shown])}
        </Box>
      )}
      </AnimatePresence>
    </Box>
  );
}
