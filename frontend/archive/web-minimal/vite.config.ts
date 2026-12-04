/// <reference types="vitest/config" />
import path from 'path';
import checker from 'vite-plugin-checker';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

// ----------------------------------------------------------------------

const PORT = 5173;

// The Python API only accepts same-origin requests for 127.0.0.1:4110, so the proxy
// presents the browser's request as coming from the API host itself.
const API = process.env.DIVVY_API || 'http://127.0.0.1:4110';
const proxy = {
  '/api': {
    target: API,
    changeOrigin: true,
    configure: (p: any) => p.on('proxyReq', (req: any) => req.removeHeader('origin')),
  },
};

export default defineConfig({
  plugins: [
    react(),
    ...(process.env.VITEST ? [] : [checker({
      typescript: true,
      eslint: {
        useFlatConfig: true,
        lintCommand: 'eslint "./src/**/*.{js,jsx,ts,tsx}"',
        dev: { logLevel: ['error'] },
      },
      overlay: {
        position: 'tl',
        initialIsOpen: false,
      },
    })]),
  ],
  resolve: {
    alias: [
      // In tests, react-router-dom (a re-export) and react-router must be one module instance.
      ...(process.env.VITEST ? [{ find: /^react-router-dom$/, replacement: 'react-router' }] : []),
      {
        find: /^src(.+)/,
        replacement: path.resolve(process.cwd(), 'src/$1'),
      },
    ],
  },
  test: { environment: 'jsdom', globals: true, setupFiles: './src/test/setup.ts', css: false, server: { deps: { inline: [/react-router/] } } },
  server: { port: PORT, host: '127.0.0.1', proxy },
  preview: { port: PORT, host: '127.0.0.1', proxy },
});
