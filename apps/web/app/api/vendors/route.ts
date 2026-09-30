import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * The tailor network. PROPOSAL — migration 0072.
 *
 * A thin proxy, like every other route here: it attaches the session and
 * passes the body through. It does NOT validate, default or reshape anything —
 * the API owns the rules, and a second copy here would be free to disagree
 * about what a valid entry is. In particular it invents no `standing` and no
 * `verified`, because there is nothing to verify against.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/vendors');
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/vendors', {
    method: 'POST',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
