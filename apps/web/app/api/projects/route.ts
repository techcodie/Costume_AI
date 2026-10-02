import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../lib/proxy';

/** Every production in this org. GET /v1/projects existed and no UI called it. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/projects');
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * Create a production. PROPOSAL — `POST /v1/projects`.
 *
 * A thin proxy, like every other route here: it attaches the session and passes
 * the body through, validating nothing. The API owns the rules, and a second
 * copy here would be free to disagree about what a valid production is — in
 * particular about whether a production house may be typed rather than chosen,
 * which is the one thing that create path refuses.
 *
 * It does NOT switch to what it created. That is `projects/switch/route.ts`,
 * separate so a failed switch cannot leave a caller pointed at a production
 * that was not made.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/projects', {
    method: 'POST',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
