import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

type Context = { params: Promise<{ id: string; imageId: string }> };

/** `{ backImageId }` — an image already on this board becomes the back view of `imageId`. */
export async function PUT(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/back-view?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(await request.json()) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Unlink: the back becomes a normal image on the board again. */
export async function DELETE(_request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/back-view?projectId=${session.projectId}`, { method: 'DELETE' },
  );
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
