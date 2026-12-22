import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The body a character is shown on — `{ build: 'woman' | 'man' | 'child' | null }` —
 * and nothing else. Its own route because the measurement PUT replaces the
 * whole profile; this only carries the session's production.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const result = await apiFetch<unknown>(
    session, `/v1/characters/${encodeURIComponent(id)}/build?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
