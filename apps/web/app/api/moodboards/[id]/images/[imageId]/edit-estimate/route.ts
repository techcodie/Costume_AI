import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

/** Calls, cost per call, the provider state and this month's limit — all from the API. */
export async function GET(_request: Request, context: { params: Promise<{ id: string; imageId: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/moodboards/${id}/images/${imageId}/edit-estimate?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
