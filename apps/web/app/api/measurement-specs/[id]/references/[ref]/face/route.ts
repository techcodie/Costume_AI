import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

/** The face region on ONE reference picture — `ref` is the picture's row id,
 * so a write for a replaced picture finds nothing rather than the new one. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; ref: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, ref } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}/face`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; ref: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, ref } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}/face`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
