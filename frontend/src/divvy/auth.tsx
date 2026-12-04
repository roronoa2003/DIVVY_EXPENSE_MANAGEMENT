'use client';

import type { ReactNode } from 'react';

import { useMemo, useEffect, useCallback } from 'react';
import { signIn, signOut, useSession, SessionProvider } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';

import type { Me } from './types';

// ----------------------------------------------------------------------
// Auth.js-backed session hook. Same interface the screens already use.

type Status = 'loading' | 'authenticated' | 'guest';

const SIGN_IN_ERRORS: Record<string, string> = {
  rate_limited: 'Too many attempts. Wait a few minutes and try again.',
  api_unavailable: 'Cannot reach the Divvy API. Make sure it is running.',
};

function safeNext(value: string | null) {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

export function useAuth() {
  const { data, status } = useSession();
  const router = useRouter();
  const params = useSearchParams();

  const me: Me | null = useMemo(() => {
    const u = data?.user as { id?: string; name?: string; email?: string; sample?: boolean } | undefined;
    return u?.id ? { id: Number(u.id), name: u.name ?? '', email: u.email ?? '', sample: Boolean(u.sample) } : null;
  }, [data]);

  const finish = useCallback(() => {
    router.replace(safeNext(params?.get('next') ?? null));
    router.refresh();
  }, [router, params]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await signIn('credentials', { email, password, redirect: false });
      if (!result || result.error) {
        throw new Error(SIGN_IN_ERRORS[(result as { code?: string })?.code ?? ''] ?? 'Email or password is incorrect.');
      }
      finish();
    },
    [finish]
  );

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Could not create the account.');
      }
      await login(email, password);
    },
    [login]
  );

  const demoLogin = useCallback(
    async (userId: number) => {
      const result = await signIn('sample', { user_id: String(userId), redirect: false });
      if (!result || result.error) throw new Error('That sample account could not be opened.');
      finish();
    },
    [finish]
  );

  const logout = useCallback(async () => {
    await signOut({ redirect: false });
    router.replace('/sign-in');
    router.refresh();
  }, [router]);

  return {
    status: (status === 'unauthenticated' ? 'guest' : status) as Status,
    me,
    login,
    signup,
    demoLogin,
    logout,
  };
}

/** When the API says the session is gone (401), sign out cleanly and return to sign-in. */
function UnauthorizedWatcher() {
  const router = useRouter();
  useEffect(() => {
    const onUnauthorized = async () => {
      await signOut({ redirect: false });
      router.replace('/sign-in');
    };
    window.addEventListener('divvy:unauthorized', onUnauthorized);
    return () => window.removeEventListener('divvy:unauthorized', onUnauthorized);
  }, [router]);
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <UnauthorizedWatcher />
      {children}
    </SessionProvider>
  );
}
