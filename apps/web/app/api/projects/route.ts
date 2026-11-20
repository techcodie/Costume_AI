import { NextResponse } from 'next/server';
import { loadProjectRows } from '../../../lib/project-profile';
import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * Every production in this org, every page of the list. A single upstream read
 * stopped at 50, so the 51st production was missing from whatever called this.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await loadProjectRows<{ id: string }>(session);
  if (!result.ok) return NextResponse.json({ error: 'the productions could not be read' }, { status: result.status });
  return NextResponse.json({ projects: result.value, nextCursor: null });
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
