import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/design-requests/${id}?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Editable before anything is generated — `requestedChanges` and/or the
 * target, either or both. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(session, `/v1/design-requests/${id}?projectId=${session.projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
