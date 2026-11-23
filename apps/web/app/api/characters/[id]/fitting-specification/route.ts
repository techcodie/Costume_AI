import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * "Open the fitting workspace" from a character's Body view (Update 5, Prompt
 * 14d): the character's own measurement specification — the one there is, a
 * new one with the character's numbers copied in, or the several to choose
 * from. The API decides which; this only carries the session's production.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/characters/${encodeURIComponent(id)}/fitting-specification?projectId=${session.projectId}`,
    { method: 'POST', body: JSON.stringify({}) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
