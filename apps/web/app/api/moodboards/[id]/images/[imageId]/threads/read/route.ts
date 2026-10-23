import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../../lib/proxy';

/** Mark the comments of this image (and its back view) read for the signed-in person. */
export async function POST(_request: Request, context: { params: Promise<{ id: string; imageId: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/threads/read?projectId=${session.projectId}`, { method: 'POST' },
  );
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
