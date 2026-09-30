import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * The reference PICTURE on a view: put one there (by its digest), relabel it,
 * or take it off. `ref` is the view here — front or back; the API decides
 * whether the word is one.
 */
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
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; ref: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, ref } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}`,
    { method: 'PATCH', body: JSON.stringify(body) },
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
    `/v1/measurement-specifications/${id}/references/${encodeURIComponent(ref)}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
