'use client';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';

import { useDivvy } from 'src/divvy/store';

// ----------------------------------------------------------------------

const ago = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
};

/** Pulsing connection status for the API ↔ MySQL link. */
export function LiveIndicator() {
  const { error, detailLoading, lastSync } = useDivvy();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const state = error ? 'offline' : detailLoading ? 'syncing' : lastSync ? 'live' : 'syncing';
  const color = state === 'offline' ? 'error.main' : state === 'syncing' ? 'warning.main' : 'success.main';
  const label = state === 'offline' ? 'Offline' : state === 'syncing' ? 'Syncing' : 'Live';

  return (
    <Tooltip title={lastSync ? `MySQL data synced ${ago(now - lastSync)}` : 'Connecting to the Divvy API'}>
      <Box
        role="status"
        aria-label={`Connection ${label}`}
        sx={{
          px: 1.25,
          py: 0.5,
          gap: 1,
          display: { xs: 'none', sm: 'inline-flex' },
          alignItems: 'center',
          borderRadius: 5,
          typography: 'caption',
          fontWeight: 'fontWeightSemiBold',
          border: 1,
          borderColor: 'divider',
          color,
        }}
      >
        <Box component="span" sx={{ position: 'relative', width: 8, height: 8 }}>
          {state !== 'offline' && (
            <Box
              component="span"
              sx={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                bgcolor: 'currentColor',
                willChange: 'transform, opacity',
                animation: 'fx-ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite',
              }}
            />
          )}
          <Box component="span" sx={{ position: 'absolute', inset: 0, borderRadius: '50%', bgcolor: 'currentColor' }} />
        </Box>
        <Box component="span" sx={{ color: 'text.primary' }}>
          {label}
          {state === 'live' && lastSync ? (
            <Box component="span" sx={{ color: 'text.disabled', fontWeight: 400 }}>
              {' '}
              · {ago(now - lastSync)}
            </Box>
          ) : null}
        </Box>
      </Box>
    </Tooltip>
  );
}
