import type { Metadata, Viewport } from 'next';

import InitColorSchemeScript from '@mui/material/InitColorSchemeScript';

import '@fontsource-variable/dm-sans';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow/800.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import 'src/components/scrollbar/styles.css';
import 'src/components/chart/styles.css';
import 'src/global.css';
import 'src/fx/fx.css';
import './tailwind.css';

import { Providers } from './providers';

// ----------------------------------------------------------------------

export const metadata: Metadata = {
  title: { default: 'Divvy', template: '%s · Divvy' },
  description: 'Split shared expenses with friends, roommates and travel groups.',
  icons: { icon: '/favicon.ico' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F5FF' },
    { media: '(prefers-color-scheme: dark)', color: '#080918' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* sets data-color-scheme before first paint, so dark mode never flashes light */}
        <InitColorSchemeScript attribute="data-color-scheme" modeStorageKey="divvy-mode" defaultMode="light" />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
