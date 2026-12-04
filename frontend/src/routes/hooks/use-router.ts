'use client';

import { useMemo } from 'react';
import { useRouter as useNextRouter } from 'next/navigation';

// ----------------------------------------------------------------------

/** The kit's router abstraction, now backed by the Next.js App Router. */
export function useRouter() {
  const router = useNextRouter();
  return useMemo(
    () => ({
      back: () => router.back(),
      forward: () => router.forward(),
      refresh: () => router.refresh(),
      push: (href: string) => router.push(href),
      replace: (href: string) => router.replace(href),
    }),
    [router]
  );
}
