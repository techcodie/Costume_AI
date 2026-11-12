import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

type Context = { params: Promise<{ commentId: string }> };

/** `{ body }` — the author edits their own comment. */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { commentId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboard-comments/${commentId}?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(await request.json()) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** The author, an owner or an admin deletes: the words go, the place stays. */
export async function DELETE(_request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { commentId } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/moodboard-comments/${commentId}?projectId=${session.projectId}`, { method: 'DELETE' });
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
