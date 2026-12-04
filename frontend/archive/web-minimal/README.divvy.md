# Archived Divvy UI Prototype

This React + MUI prototype is retained for reference but is no longer connected to a supported API.
Its former `scripts/server.py` backend has been retired.

The maintained application is [frontend](../../README.md), backed by [backend/app.py](../../../backend/app.py).
The original design used the Minimal Free dashboard kit; see the source tree for the historical UI.

## Motion (Framer Motion) — `src/fx/motion.tsx`
`motion` (the Framer Motion package) drives the UI animation:
- `LazyMotion` (strict, `m.*` components) with the `domMax` feature set **loaded asynchronously** after first paint (+12 KB gzip on the main chunk).
- `MotionConfig reducedMotion="user"` — honours the OS "reduce motion" setting.
- Shared-layout `layoutId` highlights: sidebar active pill/bar and the ⌘K palette selection slide between items.
- `PageMotion` / `StaggerItem`: spring page entrance with staggered cards.
- `Tilt`: motion values + springs (no React re-renders on pointer move); `CountUp`: `animate()` writes text directly.
- `AnimatePresence` for the sparkline hover label, invite results and auth page transitions.
