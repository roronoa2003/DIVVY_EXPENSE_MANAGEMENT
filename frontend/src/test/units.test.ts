import { it, expect } from 'vitest';

import { splitCents, countPrices } from 'src/divvy/ocr';
import { money, CATEGORIES, equalSplit, monthlySeries } from 'src/divvy/format';

it('20 categories, legacy six included', () => {
  expect(CATEGORIES).toHaveLength(20);
  expect(new Set(CATEGORIES).size).toBe(20);
  for (const c of ['Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other']) expect(CATEGORIES).toContain(c);
});

it('splitCents matches the server (largest remainder, exact cents)', () => {
  const eq = splitCents(10, [3, 1, 2]);
  expect([...eq]).toEqual([[1, 3.34], [2, 3.33], [3, 3.33]]);
  const weighted = splitCents(1.37, [1, 2], new Map([[1, 11], [2, 2.12]]));
  expect(Math.round([...weighted.values()].reduce((a, b) => a + b, 0) * 100)).toBe(137);
  expect(weighted.get(1)! > weighted.get(2)!).toBe(true);
});

it('countPrices finds money tokens', () => {
  expect(countPrices('MILK 10.98\nTOTAL 51.91\nREG 3')).toBe(2);
  expect(countPrices('no prices here 12')).toBe(0);
});

it('format helpers', () => {
  expect(money('1234.5')).toBe('$1,234.50');
  expect(equalSplit('10.00', [3, 1, 2]).map((x) => x.share)).toEqual([3.34, 3.33, 3.33]);
  expect(monthlySeries([{ date: '2026-10-01', amount: 5, your_share: 1 }]).count).toEqual([1]);
});

import { mix, PRESETS, hslTriplet, presetOverrides } from 'src/theme/presets';

it('theme presets: four palettes, valid colour maths, full palette overrides', () => {
  expect(PRESETS.map((p) => p.id)).toEqual(['sunset', 'cyberpunk', 'professional', 'ocean']);
  for (const p of PRESETS) for (const c of [p.primary, p.secondary, p.info]) expect(c).toMatch(/^#[0-9A-F]{6}$/i);
  expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  expect(mix('#5B6CFF', '#FFFFFF', 0)).toBe('#5B6CFF');
  // Professional is black & white: its dark-mode primary is light so it stays visible on a dark page
  expect(presetOverrides('professional').colorSchemes.dark.palette.primary.main).toBe('#F4F4F5');
  expect(hslTriplet('#FF0000')).toBe('0.0 100.0% 50.0%');
  const o = presetOverrides('ocean').colorSchemes;
  expect(o.light.palette.primary.main).toBe('#0EA5E9');
  expect(o.light.palette.primary.mainChannel).toBe('14 165 233');
  expect(o.dark.palette.background.default).not.toBe(o.light.palette.background.default);
});

import { CATEGORY_PALETTE } from 'src/divvy/format';

// sRGB -> CIELAB, then the plain Euclidean distance (CIE76): ~2.3 is a just-noticeable difference, 25+ is very clear
const lab = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = c;
  const xyz = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883];
  const [fx, fy, fz] = xyz.map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};
const delta = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

it('category chart colours: every pair is clearly distinguishable (CIELAB distance >= 30)', () => {
  const worst = Math.min(...CATEGORY_PALETTE.flatMap((a, i) => CATEGORY_PALETTE.slice(i + 1).map((b) => delta(a, b))));
  expect(worst).toBeGreaterThanOrEqual(30);
  // slices that sit next to each other in the pie (rank 1-6) differ even more
  for (let i = 0; i < 5; i += 1) expect(delta(CATEGORY_PALETTE[i], CATEGORY_PALETTE[i + 1])).toBeGreaterThanOrEqual(40);
  expect(new Set(CATEGORY_PALETTE).size).toBe(8);
});
