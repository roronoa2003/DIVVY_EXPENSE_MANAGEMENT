'use client';

import { useIsClient } from 'minimal-shared/hooks';
import { mergeClasses } from 'minimal-shared/utils';
import { lazy, useState, Suspense, useEffect } from 'react';

import { styled } from '@mui/material/styles';

import { chartClasses } from './classes';
import { ChartLoading } from './components';

import type { ChartProps } from './types';

// ----------------------------------------------------------------------

const loadApex = () => import('react-apexcharts');
const LazyChart = lazy(() => loadApex().then((module) => ({ default: module.default })));

/** Warm the chart library in the background (called after sign-in) so the first chart page doesn't parse it on click. */
export const preloadCharts = () => loadApex();

// Mount charts one per frame instead of all at once, so a page with several charts never blocks
// the main thread for long. Each chart takes the next slot in a short, self-resetting queue.
let queued = 0;
function useStaggeredMount() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const slot = queued++;
    let done = false;
    let raf = 0;
    const release = () => {
      if (!done) {
        done = true;
        queued = Math.max(0, queued - 1);
      }
    };
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(() => {
        release();
        setReady(true);
      });
    }, 16 + slot * 24);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      release();
    };
  }, []);
  return ready;
}

export function Chart({ type, series, options, slotProps, className, sx, ...other }: ChartProps) {
  const isClient = useIsClient();
  const ready = useStaggeredMount();

  const renderFallback = () => <ChartLoading type={type} sx={slotProps?.loading} />;

  return (
    <ChartRoot
      dir="ltr"
      className={mergeClasses([chartClasses.root, className])}
      sx={sx}
      {...other}
    >
      {isClient && ready ? (
        <Suspense fallback={renderFallback()}>
          <LazyChart type={type} series={series} options={options} width="100%" height="100%" />
        </Suspense>
      ) : (
        renderFallback()
      )}
    </ChartRoot>
  );
}

// ----------------------------------------------------------------------

const ChartRoot = styled('div')(({ theme }) => ({
  width: '100%',
  flexShrink: 0,
  position: 'relative',
  borderRadius: theme.shape.borderRadius * 1.5,
}));
