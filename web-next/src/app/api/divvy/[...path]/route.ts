import type { NextRequest } from 'next/server';

import { auth } from 'src/auth';
import { pythonFetch } from 'src/server/python';

// ----------------------------------------------------------------------
// Same-origin API for the browser. Identity comes from the Auth.js session (never from the client)
// and is passed to Python with the server-only proxy secret. Python's own cookies are not forwarded.

const MAX_BODY = 131072;

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!path?.length || path[0] === 'auth') {
    return Response.json({ error: 'Not found.' }, { status: 404 }); // sign-in goes through Auth.js
  }
  if (req.method === 'POST') {
    const origin = req.headers.get('origin');
    // compare with the Host header the browser used (nextUrl normalises 127.0.0.1 to localhost)
    if (origin && new URL(origin).host !== req.headers.get('host')) {
      return Response.json({ error: 'Cross-site request blocked.' }, { status: 403 });
    }
  }
  const session = await auth();
  const body = req.method === 'POST' ? await req.text() : undefined;
  if (body && body.length > MAX_BODY) return Response.json({ error: 'The request is too large.' }, { status: 413 });

  let upstream: Response;
  try {
    upstream = await pythonFetch(
      `/api/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`,
      { method: req.method, body },
      session?.user?.id ?? null
    );
  } catch {
    return Response.json({
      error: 'Cannot reach FastAPI. Start it from the repository root with: .venv/bin/python -m uvicorn scripts.fastapi_app:app --host 127.0.0.1 --port 4111',
    }, { status: 503 });
  }
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const GET = forward;
export const POST = forward;
export const dynamic = 'force-dynamic';
