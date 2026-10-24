import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** One garment's name, type, fit, order, visibility or notes. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; garmentId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, garmentId } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/garments/${garmentId}?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * Remove a garment and its allowances. Not its measurements — the body is
 * measured once for the whole costume and belongs to no garment, so there is
 * nothing here for a delete to take with it.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; garmentId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, garmentId } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/garments/${garmentId}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
