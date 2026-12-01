import type { NextRequest } from 'next/server';

import { pythonFetch } from 'src/server/python';

// ----------------------------------------------------------------------
// Creates the account in Python (Users table); the browser then signs in through Auth.js.

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  // compare with the Host header the browser used (nextUrl normalises 127.0.0.1 to localhost)
    if (origin && new URL(origin).host !== req.headers.get('host')) {
    return Response.json({ error: 'Cross-site request blocked.' }, { status: 403 });
  }
  const body = await req.text();
  if (body.length > 4096) return Response.json({ error: 'The request is too large.' }, { status: 413 });
  try {
    const upstream = await pythonFetch('/api/auth/signup', { method: 'POST', body });
    const data = await upstream.json();
    return Response.json(upstream.ok ? { ok: true } : { error: data.error }, { status: upstream.status });
  } catch {
    return Response.json({ error: 'Cannot reach the Divvy API.' }, { status: 503 });
  }
}
