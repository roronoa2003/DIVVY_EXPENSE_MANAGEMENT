import { createPaletteChannel } from 'minimal-shared/utils';

// ----------------------------------------------------------------------
// Live theme presets. Each preset defines three brand colours; shades, tinted surfaces and the
// HeroUI colours are derived from them, so the whole UI (MUI, charts, HeroUI) re-colours together.

export type PresetId = 'sunset' | 'cyberpunk' | 'professional' | 'ocean';

export type Preset = {
  id: PresetId;
  name: string;
  tagline: string;
  primary: string;
  secondary: string;
  info: string;
  /** Optional brand colour for dark mode (a black primary would vanish on a dark page). */
  darkPrimary?: string;
};

export const PRESETS: Preset[] = [
  { id: 'sunset', name: 'Sunset', tagline: 'Orange · hot pink · gold', primary: '#FF6B3D', secondary: '#FF2E7E', info: '#FFB020' },
  { id: 'cyberpunk', name: 'Cyberpunk', tagline: 'Neon magenta · violet · cyan', primary: '#FF2BD6', secondary: '#7C3AED', info: '#00E5FF' },
  { id: 'professional', name: 'Professional', tagline: 'Black · white · grey', primary: '#18181B', secondary: '#52525B', info: '#71717A', darkPrimary: '#F4F4F5' },
  { id: 'ocean', name: 'Ocean', tagline: 'Sky · indigo · seafoam', primary: '#0EA5E9', secondary: '#6366F1', info: '#14B8A6' },
];

export const DEFAULT_PRESET: PresetId = 'sunset';
export const isPresetId = (v: unknown): v is PresetId => PRESETS.some((p) => p.id === v);

// ---------------------------------------------------------------------- colour maths

const toRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** Mix `a` toward `b` by `t` (0 = a, 1 = b). */
export function mix(a: string, b: string, t: number) {
  const [ar, ag, ab] = toRgb(a);
  const [br, bg, bb] = toRgb(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/** "H S% L%" (space separated), the format HeroUI's CSS variables use. */
export function hslTriplet(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return `${h.toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`;
}

const shades = (main: string) => ({
  lighter: mix(main, '#FFFFFF', 0.84),
  light: mix(main, '#FFFFFF', 0.45),
  main,
  dark: mix(main, '#000000', 0.32),
  darker: mix(main, '#000000', 0.6),
  contrastText: '#FFFFFF',
});

/** Shades for a light brand colour (white-ish primary in dark mode): dark text on top of it. */
const lightShades = (main: string) => ({ ...shades(main), contrastText: '#18181B' });

// ---------------------------------------------------------------------- MUI overrides

/** Palette overrides for createTheme (merged over the base theme).  */
export function presetOverrides(id: PresetId) {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  // Charts draw with primary.dark. For the black & white preset that shade is a mid grey,
  // so bars and lines stay visible on both the white page and the black one.
  const mono = p.darkPrimary ? { dark: '#71717A', darker: '#52525B' } : {};
  const primary = createPaletteChannel({ ...shades(p.primary), ...mono });
  const secondary = createPaletteChannel(shades(p.secondary));
  const info = createPaletteChannel(shades(p.info));
  const darkPrimary = p.darkPrimary ? createPaletteChannel({ ...lightShades(p.darkPrimary), ...mono }) : primary;
  return {
    colorSchemes: {
      light: {
        palette: {
          primary,
          secondary,
          info,
          background: createPaletteChannel({
            paper: '#FFFFFF',
            default: mix(p.primary, '#FFFFFF', 0.945),
            neutral: mix(p.primary, '#FFFFFF', 0.885),
          }),
        },
      },
      dark: {
        palette: {
          primary: darkPrimary,
          secondary,
          info,
          background: createPaletteChannel({
            paper: mix(p.primary, '#000000', 0.83),
            default: mix(p.primary, '#000000', 0.92),
            neutral: mix(p.primary, '#000000', 0.73),
          }),
        },
      },
    },
  } as any;
}

/** HeroUI reads --heroui-* HSL variables; set them from the preset so its buttons follow. */
export function applyHeroColors(id: PresetId) {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  const root = document.documentElement.style;
  root.setProperty('--heroui-primary', hslTriplet(p.primary));
  root.setProperty('--heroui-primary-foreground', '0 0% 100%');
  root.setProperty('--heroui-primary-dark', hslTriplet(p.darkPrimary ?? p.primary));
  root.setProperty('--heroui-primary-foreground-dark', p.darkPrimary ? '240 6% 10%' : '0 0% 100%');
  root.setProperty('--heroui-secondary', hslTriplet(p.secondary));
  root.setProperty('--heroui-secondary-foreground', '0 0% 100%');
  document.documentElement.dataset.preset = id;
}
