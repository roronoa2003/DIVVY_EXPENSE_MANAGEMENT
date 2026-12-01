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

// jsdom cannot draw SVG charts; the data feeding them is covered by the format tests.
vi.mock('src/components/chart', async () => {
  const actual = await vi.importActual<any>('src/components/chart');
  return { ...actual, Chart: () => null };
});
