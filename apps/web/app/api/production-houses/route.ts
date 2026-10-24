import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * Production houses. PROPOSAL — migration 0074.
 *
 * A thin proxy, like every other route here: it attaches the session and passes
 * the body through. It does NOT validate, default or reshape anything — the API
 * owns the rules, and a second copy here would be free to disagree about what a
 * valid house is. In particular it merges nothing and resolves no suspected
 * duplicate: there is no endpoint that does, deliberately.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/production-houses');
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/production-houses', {
    method: 'POST',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
