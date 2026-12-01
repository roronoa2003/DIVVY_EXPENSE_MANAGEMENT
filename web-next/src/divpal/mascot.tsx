'use client';

import { useRef, useEffect } from 'react';
import { m, useSpring, useTransform, useMotionValue } from 'motion/react';

import Box from '@mui/material/Box';

// ----------------------------------------------------------------------

export type Face = 'idle' | 'thinking' | 'happy' | 'worried';

type Props = { face: Face; size?: number; follow?: boolean };

/**
 * DIVPAL: a piggy-bank pal. Everything is plain SVG + transforms (cheap to animate):
 * eyes follow your cursor, blink on their own, a coin spins while it thinks, and a worried / happy face
 * reacts to what it just told you.
 * Colours come from the theme variables, so DIVPAL changes with the colour theme.
 */
export function Mascot({ face, size = 96, follow = true }: Props) {
  const root = useRef<SVGSVGElement>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 200, damping: 20 });
  const sy = useSpring(py, { stiffness: 200, damping: 20 });
  const lookX = useTransform(sx, (v) => (face === 'thinking' ? 3 : v));
  const lookY = useTransform(sy, (v) => (face === 'thinking' ? -3 : v));

  // eyes follow the pointer (one cheap listener, throttled to animation frames)
  useEffect(() => {
    if (!follow) return undefined;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = root.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const dist = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, dist / 160) * 3.2;
        px.set((dx / dist) * k);
        py.set((dy / dist) * k);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [follow, px, py]);

  const squint = face === 'happy';
  const earRotate = face === 'worried' ? -10 : 0;

  return (
    <Box
      component="svg"
      ref={root}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`DIVPAL is ${face === 'thinking' ? 'thinking' : face === 'worried' ? 'worried' : face === 'happy' ? 'happy' : 'ready'}`}
      data-face={face}
      sx={{
        width: size,
        height: size,
        overflow: 'visible',
        display: 'block',
        '@keyframes divpal-blink': { '0%, 92%, 100%': { transform: 'scaleY(0)' }, '95%': { transform: 'scaleY(1)' } },
        '.lid': { transformBox: 'fill-box', transformOrigin: 'top center', animation: 'divpal-blink 4.8s infinite', transform: 'scaleY(0)' },
      }}
    >
      <defs>
        <linearGradient id="dp-body" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--palette-primary-light)' }} />
          <stop offset="55%" style={{ stopColor: 'var(--palette-primary-main)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--palette-secondary-main)' }} />
        </linearGradient>
        <radialGradient id="dp-shine" cx="30%" cy="25%" r="60%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dp-coin" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#FFF1A8" />
          <stop offset="100%" stopColor="#F5B301" />
        </radialGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="60" cy="112" rx="34" ry="5" fill="rgba(0,0,0,0.22)" />

      {/* the whole pal bobs gently */}
      <m.g
        animate={{ y: face === 'happy' ? [0, -8, 0] : [0, -4, 0] }}
        transition={{ duration: face === 'happy' ? 0.6 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* feet */}
        <rect x="34" y="96" width="16" height="14" rx="6" style={{ fill: 'var(--palette-primary-dark)' }} />
        <rect x="70" y="96" width="16" height="14" rx="6" style={{ fill: 'var(--palette-primary-dark)' }} />

        {/* ears */}
        <m.path d="M32 42 L26 22 L48 34 Z" style={{ fill: 'var(--palette-primary-dark)', transformOrigin: '36px 38px' }} animate={{ rotate: -earRotate }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} strokeLinejoin="round" stroke="var(--palette-primary-dark)" strokeWidth="4" />
        <m.path d="M88 42 L94 22 L72 34 Z" style={{ fill: 'var(--palette-primary-dark)', transformOrigin: '84px 38px' }} animate={{ rotate: earRotate }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} strokeLinejoin="round" stroke="var(--palette-primary-dark)" strokeWidth="4" />

        {/* body */}
        <ellipse cx="60" cy="66" rx="46" ry="40" fill="url(#dp-body)" />
        <ellipse cx="60" cy="66" rx="46" ry="40" fill="url(#dp-shine)" />

        {/* coin slot + coin */}
        <rect x="44" y="28" width="32" height="7" rx="3.5" fill="rgba(0,0,0,0.42)" />
        <m.g
          style={{ transformOrigin: '60px 24px' }}
          animate={face === 'happy' ? { y: [-14, 8], opacity: [1, 0] } : { y: 0, opacity: 1 }}
          transition={face === 'happy' ? { duration: 0.7, repeat: Infinity, repeatDelay: 0.5 } : { duration: 0.2 }}
        >
          <m.g style={{ transformOrigin: '60px 22px' }} animate={face === 'thinking' ? { scaleX: [1, 0.1, 1] } : { scaleX: 1 }} transition={{ duration: 0.9, repeat: face === 'thinking' ? Infinity : 0, ease: 'easeInOut' }}>
            <circle cx="60" cy="22" r="9" fill="url(#dp-coin)" stroke="#C98A00" strokeWidth="1.5" />
            <text x="60" y="26.5" textAnchor="middle" fontSize="12" fontWeight="800" fill="#9A6A00" fontFamily="system-ui, sans-serif">$</text>
          </m.g>
        </m.g>

        {/* cheeks */}
        <circle cx="34" cy="76" r="6.5" fill="#FF8FB1" opacity="0.55" />
        <circle cx="86" cy="76" r="6.5" fill="#FF8FB1" opacity="0.55" />

        {/* eyes */}
        {squint ? (
          <>
            <path d="M38 62 Q46 52 54 62" fill="none" stroke="#1d1d3a" strokeWidth="4" strokeLinecap="round" />
            <path d="M66 62 Q74 52 82 62" fill="none" stroke="#1d1d3a" strokeWidth="4" strokeLinecap="round" />
          </>
        ) : (
          <>
            {[46, 74].map((cx) => (
              <g key={cx}>
                <circle cx={cx} cy="58" r="10.5" fill="#fff" />
                <m.g style={{ x: lookX, y: lookY }}>
                  <circle cx={cx} cy="58" r="5.6" fill="#1d1d3a" />
                  <circle cx={cx + 1.8} cy="55.8" r="1.8" fill="#fff" />
                </m.g>
                <circle className="lid" cx={cx} cy="58" r="10.8" style={{ fill: 'var(--palette-primary-main)' }} />
              </g>
            ))}
            {face === 'worried' && (
              <>
                <path d="M36 44 L54 49" stroke="#1d1d3a" strokeWidth="3.4" strokeLinecap="round" />
                <path d="M84 44 L66 49" stroke="#1d1d3a" strokeWidth="3.4" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {/* snout + mouth */}
        <ellipse cx="60" cy="78" rx="14" ry="9.5" fill="rgba(255,255,255,0.35)" />
        <circle cx="55.5" cy="76.5" r="1.6" fill="rgba(0,0,0,0.5)" />
        <circle cx="64.5" cy="76.5" r="1.6" fill="rgba(0,0,0,0.5)" />
        {face === 'worried' ? (
          <path d="M52 88 Q60 82 68 88" fill="none" stroke="#3a1030" strokeWidth="3" strokeLinecap="round" />
        ) : (
          <path d="M52 84 Q60 91 68 84" fill="none" stroke="#3a1030" strokeWidth="3" strokeLinecap="round" />
        )}

        {/* thinking dots / worry drop */}
        {face === 'thinking' && (
          <g>
            {[0, 1, 2].map((i) => (
              <m.circle key={i} cx={94 + i * 9} cy={20 - i * 4} r="3" style={{ fill: 'var(--palette-primary-main)' }} animate={{ opacity: [0.2, 1, 0.2], y: [0, -3, 0] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }} />
            ))}
          </g>
        )}
        {face === 'worried' && <path d="M98 40 q4 8 0 11 q-4 -3 0 -11z" fill="#7FD1FF" />}
      </m.g>
    </Box>
  );
}
