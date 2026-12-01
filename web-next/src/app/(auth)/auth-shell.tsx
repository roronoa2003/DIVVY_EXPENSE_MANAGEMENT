'use client';

import { m } from 'motion/react';
import { usePathname } from 'next/navigation';

import { AuthLayout } from 'src/layouts/auth';

// ----------------------------------------------------------------------

/** Auth pages swap with a soft spring (sign-in ⇄ sign-up ⇄ join). */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <AuthLayout>
      <m.div key={pathname} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
        {children}
      </m.div>
    </AuthLayout>
  );
}
