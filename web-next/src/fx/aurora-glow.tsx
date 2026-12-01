'use client';

// ----------------------------------------------------------------------

/**
 * Three big soft colour pools drifting slowly behind the app.
 * Performance: no blur/filter (radial gradients are already soft), animated with CSS transforms only
 * (compositor-driven, never repaints), `contain: strict` so it can't affect layout, paused in background
 * tabs by the browser and disabled by prefers-reduced-motion (see fx.css).
 */
export function AuroraGlow() {
  return (
    <div className="fx-aurora" aria-hidden>
      <span className="fx-aurora__blob fx-aurora__blob--1" />
      <span className="fx-aurora__blob fx-aurora__blob--2" />
      <span className="fx-aurora__blob fx-aurora__blob--3" />
    </div>
  );
}
