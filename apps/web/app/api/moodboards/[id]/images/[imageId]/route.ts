import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** 204 carries no body — `NextResponse.json(null)` on one is a body, which the
 * browser then fails to parse on an otherwise successful delete. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/moodboards/${id}/images/${imageId}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}

/** Recategorise or annotate one reference — `{ category, note }`, either or
 * both. `note: null` clears it; `note` omitted leaves it alone. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/moodboards/${id}/images/${imageId}?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
