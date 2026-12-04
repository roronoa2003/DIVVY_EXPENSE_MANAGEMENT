import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The Python API only accepts same-origin requests for 127.0.0.1:4110, so the proxy
// presents the browser's request as coming from the API host itself.
const API = process.env.DIVVY_API || 'http://127.0.0.1:4110';
const proxy = {
  '/api': {
    target: API,
    changeOrigin: true,
    configure: (p) => p.on('proxyReq', (req) => req.removeHeader('origin')),
  },
};

export default defineConfig({
  plugins: [react()],
  esbuild: { jsx: 'automatic' },
  oxc: { jsx: { runtime: 'automatic' } },
  server: { port: 5173, host: '127.0.0.1', proxy },
  preview: { port: 5173, host: '127.0.0.1', proxy },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/test/setup.js' },
});
