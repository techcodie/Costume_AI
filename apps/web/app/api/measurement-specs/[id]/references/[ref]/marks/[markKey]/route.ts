import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../../lib/proxy';

/** One mark on ONE reference picture — `ref` is the picture's row id. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; ref: string; markKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, ref, markKey } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}/marks/${encodeURIComponent(markKey)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; ref: string; markKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, ref, markKey } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}/marks/${encodeURIComponent(markKey)}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
