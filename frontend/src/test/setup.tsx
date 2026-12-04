import { vi, afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(cleanup);

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as any).ResizeObserver = RO;
window.scrollTo = (() => {}) as any;
Element.prototype.scrollIntoView = () => {};
if (!window.matchMedia) {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as any;
}

// ---- Next.js router: a tiny in-memory router the tests can inspect
export const nav = {
  pathname: '/',
  search: '',
  params: {} as Record<string, string>,
  push: vi.fn((href: string) => {
    nav.pathname = href.split('?')[0];
  }),
  replace: vi.fn((href: string) => {
    nav.pathname = href.split('?')[0];
  }),
  refresh: vi.fn(),
};
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh, back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useParams: () => nav.params,
  redirect: vi.fn(),
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: React.forwardRef<HTMLAnchorElement, any>(({ href, children, prefetch, replace, scroll, ...rest }, ref) =>
      React.createElement(
        'a',
        { ...rest, ref, href, onClick: (e: any) => { e.preventDefault(); rest.onClick?.(e); nav.push(href); } },
        children
      )
    ),
  };
});

// ---- Auth.js client
export const session = {
  data: null as null | { user: { id: string; name: string; email: string; sample: boolean } },
};
export const authCalls = { signIn: vi.fn(), signOut: vi.fn() };
vi.mock('next-auth/react', () => ({
  SessionProvider: ({ children }: any) => children,
  useSession: () => ({ data: session.data, status: session.data ? 'authenticated' : 'unauthenticated', update: vi.fn() }),
  signIn: (...args: any[]) => authCalls.signIn(...args),
  signOut: (...args: any[]) => authCalls.signOut(...args),
}));

// ---- MUI's Next cache provider needs the Next server runtime; pass-through in tests
vi.mock('@mui/material-nextjs/v15-appRouter', () => ({ AppRouterCacheProvider: ({ children }: any) => children }));

// ---- jsdom cannot draw SVG charts. The stand-in is a button that fires the same event ApexCharts fires
// when a slice/bar is clicked (dataPointSelection), with the data-point index chosen by the test.
export const chartPick = { index: 0 };
export const chartOptions: Record<string, any[]> = { pie: [], bar: [] };
vi.mock('src/components/chart', async () => {
  const actual = await vi.importActual<any>('src/components/chart');
  const React = await import('react');
  return {
    ...actual,
    Chart: ({ type, options }: any) => {
      (chartOptions[type] ??= []).push(options);
      return React.createElement('button', {
        type: 'button',
        'data-testid': `chart-${type}`,
        'aria-label': `${type} chart`,
        onClick: () => options?.chart?.events?.dataPointSelection?.({}, {}, { dataPointIndex: chartPick.index }),
      });
    },
  };
});
