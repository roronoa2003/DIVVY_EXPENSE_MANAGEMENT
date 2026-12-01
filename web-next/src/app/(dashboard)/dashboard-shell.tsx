'use client';

import { Suspense } from 'react';

import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';

import { useAuth } from 'src/divvy/auth';
import { DivvyProvider } from 'src/divvy/store';
import { DashboardLayout } from 'src/layouts/dashboard';

// ----------------------------------------------------------------------

export function Splash() {
  return (
    <Box sx={{ flex: '1 1 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <LinearProgress aria-label="Loading" sx={{ width: 1, maxWidth: 320 }} />
    </Box>
  );
}

/** Each signed-in person gets a fresh workspace store (keyed by user id). */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();
  if (!me) return <Splash />;
  return (
    <DivvyProvider key={me.id} me={me}>
      <DashboardLayout>
        <Suspense fallback={<Splash />}>{children}</Suspense>
      </DashboardLayout>
    </DivvyProvider>
  );
}
