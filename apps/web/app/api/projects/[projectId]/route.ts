import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * PATCH /api/projects/:projectId — rename the production.
 *
 * The title is the heading on the master breakdown and on every per-character
 * plot, so "Untitled Development Project" was printed on the documents a
 * costume department works from and there was no way to change it. See the API
 * route for why this renames and does nothing else.
 *
 * The body is passed through rather than re-validated here. The API owns the
 * rules — empty, over-long, wrong type — and duplicating them would make two
 * places that have to agree about what a title may be.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { projectId } = await context.params;
  const body = await request.json().catch(() => null);
  const result = await apiFetch<unknown>(session, `/v1/projects/${projectId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
