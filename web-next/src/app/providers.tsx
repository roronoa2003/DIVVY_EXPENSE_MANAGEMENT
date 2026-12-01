'use client';

import type { ReactNode } from 'react';

import { useEffect } from 'react';
import { HeroUIProvider } from '@heroui/system';
import { useRouter } from 'next/navigation';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';

import { useColorScheme } from '@mui/material/styles';

import { MotionProvider } from 'src/fx/motion';
import { AuthProvider } from 'src/divvy/auth';
import { ThemeProvider } from 'src/theme/theme-provider';
import { PresetProvider } from 'src/theme/preset-context';

// ----------------------------------------------------------------------

/** HeroUI follows a `.dark` class; MUI uses data-color-scheme. Keep them in sync. */
function ColorSchemeSync() {
  const { mode, systemMode } = useColorScheme();
  const resolved = mode === 'system' ? systemMode : mode;
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }, [resolved]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    // enableCssLayer puts MUI's Emotion CSS in @layer mui (see tailwind.css for the layer order)
    <AppRouterCacheProvider options={{ key: 'css', enableCssLayer: true }}>
      <PresetProvider>
      <ThemeProvider>
        <ColorSchemeSync />
        <HeroUIProvider navigate={router.push} disableAnimation={false}>
          <MotionProvider>
            <AuthProvider>{children}</AuthProvider>
          </MotionProvider>
        </HeroUIProvider>
      </ThemeProvider>
      </PresetProvider>
    </AppRouterCacheProvider>
  );
}
