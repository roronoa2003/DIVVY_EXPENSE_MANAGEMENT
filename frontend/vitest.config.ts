import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: [{ find: /^src(.+)/, replacement: path.resolve(import.meta.dirname, 'src/$1') }] },
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 20000,
    setupFiles: './src/test/setup.tsx',
    css: false,
    server: { deps: { inline: [/@heroui/, /@mui/] } },
  },
});
