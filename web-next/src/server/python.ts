import 'server-only';

import { readFileSync } from 'node:fs';
import path from 'node:path';

// ----------------------------------------------------------------------
// Server-only bridge to the Python API (MySQL access, validation, Cohere).
// The Python API trusts the X-Divvy-User header ONLY when it carries the shared proxy secret,
// which never leaves the server.

const API = process.env.DIVVY_API ?? 'http://127.0.0.1:4111';
let cachedSecret: string | null = null;

function proxySecret() {
  if (!cachedSecret) {
    cachedSecret = (
      process.env.DIVVY_PROXY_SECRET ??
      readFileSync(path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DIVVY_PROXY_SECRET_FILE ?? '../.divvy_proxy_secret'), 'utf8')
    ).trim();
  }
  return cachedSecret;
}

export async function pythonFetch(pathname: string, init: RequestInit = {}, userId?: string | number | null) {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Divvy-Proxy-Key', proxySecret());
  if (userId) headers.set('X-Divvy-User', String(userId));
  return fetch(`${API}${pathname}`, { ...init, headers, cache: 'no-store' });
}
