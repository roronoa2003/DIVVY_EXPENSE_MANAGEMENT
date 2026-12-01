import type { ReactNode } from 'react';

import { Navigate, useLocation, useSearchParams } from 'react-router-dom';

import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';

import { useAuth } from 'src/divvy/auth';
import { DivvyProvider } from 'src/divvy/store';

// ----------------------------------------------------------------------

export function Splash() {
  return (
    <Box sx={{ flex: '1 1 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <LinearProgress aria-label="Loading" sx={{ width: 1, maxWidth: 320 }} />
    </Box>
  );
}

/** Signed-in area. Each person gets a fresh workspace store (keyed by user id). */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { status, me } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'guest' || !me) {
    const next = location.pathname + location.search;
    return <Navigate replace to={next === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`} />;
  }
  return <DivvyProvider key={me.id}>{children}</DivvyProvider>;
}

/** Sign-in / sign-up: once authenticated, continue to ?next= (same-origin paths only) or home. */
export function GuestGuard({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const [params] = useSearchParams();
  if (status === 'loading') return <Splash />;
  if (status === 'authenticated') {
    const next = params.get('next') ?? '/';
    return <Navigate replace to={next.startsWith('/') && !next.startsWith('//') ? next : '/'} />;
  }
  return <>{children}</>;
}
