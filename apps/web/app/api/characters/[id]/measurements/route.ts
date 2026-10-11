import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/characters/${id}/measurements?projectId=${session.projectId}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** PUT, not PATCH: the form holds every field and submits all of them. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session, `/v1/characters/${id}/measurements?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
