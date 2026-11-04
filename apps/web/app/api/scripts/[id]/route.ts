import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * DELETE — the one way a script leaves the product (migration 0078).
 *
 * The API's refusals pass through untouched, because the screen says
 * something different for each: 403 is "only an owner or admin", 409 names the
 * moodboards that still use the script. An optional `reason` travels in the
 * body to the deletion's audit row.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.text();
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}`, body === '' ? { method: 'DELETE' } : { method: 'DELETE', body },
  );
  return NextResponse.json(result.body, { status: result.status });
}
