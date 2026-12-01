'use client';

import type { ThemeProviderProps as MuiThemeProviderProps } from '@mui/material/styles';

import { useMemo } from 'react';
import { merge } from 'es-toolkit';

import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider as ThemeVarsProvider } from '@mui/material/styles';

import { createTheme } from './create-theme';
import { presetOverrides } from './presets';
import { usePreset } from './preset-context';

import type {} from './extend-theme-types';
import type { ThemeOptions } from './types';

// ----------------------------------------------------------------------

export type ThemeProviderProps = Partial<MuiThemeProviderProps> & {
  themeOverrides?: ThemeOptions;
};

export function ThemeProvider({ themeOverrides, children, ...other }: ThemeProviderProps) {
  const { preset } = usePreset();
  // Rebuilt only when the preset changes (not on every render).
  const theme = useMemo(
    () => createTheme({ themeOverrides: merge(presetOverrides(preset), themeOverrides ?? {}) }),
    [preset, themeOverrides]
  );

  return (
    <ThemeVarsProvider defaultMode="light" modeStorageKey="divvy-mode" theme={theme} {...other}>
      <CssBaseline />
      {children}
    </ThemeVarsProvider>
  );
}
