import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../../lib/proxy';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; imageId: string; annotationId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId, annotationId } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/annotations/${annotationId}?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** 204 carries no body — see moodboards' own image DELETE proxy for why a
 * JSON body is never sent on one. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; imageId: string; annotationId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId, annotationId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/annotations/${annotationId}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
