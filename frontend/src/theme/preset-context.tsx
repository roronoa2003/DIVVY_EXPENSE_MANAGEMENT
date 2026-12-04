'use client';

import type { ReactNode } from 'react';

import { useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { DEFAULT_PRESET, isPresetId, applyHeroColors } from './presets';

import type { PresetId } from './presets';

// ----------------------------------------------------------------------

const KEY = 'divvy-preset';
type Ctx = { preset: PresetId; setPreset: (id: PresetId) => void };
const PresetCtx = createContext<Ctx>({ preset: DEFAULT_PRESET, setPreset: () => {} });

export const usePreset = () => useContext(PresetCtx);

/** Remembers the chosen preset and applies it to HeroUI + <html data-preset>. */
export function PresetProvider({ children }: { children: ReactNode }) {
  const [preset, setPresetState] = useState<PresetId>(DEFAULT_PRESET);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (isPresetId(saved)) setPresetState(saved);
    } catch {
      /* persistence is optional */
    }
  }, []);

  useEffect(() => {
    applyHeroColors(preset);
  }, [preset]);

  const setPreset = useCallback((id: PresetId) => {
    setPresetState(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* persistence is optional */
    }
  }, []);

  const value = useMemo(() => ({ preset, setPreset }), [preset, setPreset]);
  return <PresetCtx.Provider value={value}>{children}</PresetCtx.Provider>;
}
