import type { ReactNode } from 'react';

import { useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { api, post } from './api';

import type { Me } from './types';

// ----------------------------------------------------------------------

type Status = 'loading' | 'authenticated' | 'guest';

type AuthStore = {
  status: Status;
  me: Me | null;
  login: (email: string, password: string) => Promise<Me>;
  signup: (name: string, email: string, password: string) => Promise<Me>;
  demoLogin: (userId: number) => Promise<Me>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<AuthStore | null>(null);

export function useAuth(): AuthStore {
  const value = useContext(AuthCtx);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

/** Session state. The session itself is an HttpOnly cookie set by the API; the browser never sees the token. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);

  const become = useCallback((user: Me | null) => {
    setMe(user);
    setStatus(user ? 'authenticated' : 'guest');
    return user as Me;
  }, []);

  useEffect(() => {
    api<{ user: Me }>('/auth/me')
      .then((r) => become(r.user))
      .catch(() => become(null));
    const onUnauthorized = () => become(null);
    window.addEventListener('divvy:unauthorized', onUnauthorized);
    return () => window.removeEventListener('divvy:unauthorized', onUnauthorized);
  }, [become]);

  const value = useMemo<AuthStore>(
    () => ({
      status,
      me,
      login: async (email, password) => become((await post<{ user: Me }>('/auth/login', { email, password })).user),
      signup: async (name, email, password) =>
        become((await post<{ user: Me }>('/auth/signup', { name, email, password })).user),
      demoLogin: async (userId) => become((await post<{ user: Me }>('/auth/demo', { user_id: userId })).user),
      logout: async () => {
        try {
          await post('/auth/logout', {});
        } finally {
          become(null);
        }
      },
    }),
    [status, me, become]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
