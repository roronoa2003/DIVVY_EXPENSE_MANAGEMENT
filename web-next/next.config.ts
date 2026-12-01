import type { NextConfig } from 'next';

import path from 'node:path';

const config: NextConfig = {
  reactStrictMode: true,
  turbopack: { root: path.resolve(import.meta.dirname) },
  poweredByHeader: false,
  // ApexCharts / Tesseract are client-only and loaded lazily; MUI icons-material is not used.
  experimental: { optimizePackageImports: ['@mui/material', '@mui/lab', 'minimal-shared', 'es-toolkit'] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default config;
