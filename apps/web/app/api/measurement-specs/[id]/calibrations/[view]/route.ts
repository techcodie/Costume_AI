import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * The photo scale for one view. PUT is idempotent by (specification, view) —
 * re-calibrating replaces, because a photograph has one true scale and an old
 * wrong one is not history worth keeping.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; view: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, view } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/calibrations/${encodeURIComponent(view)}?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; view: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, view } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/calibrations/${encodeURIComponent(view)}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  // 204 carries no body; NextResponse.json(null, {status:204}) would be a lie
  // about there being one.
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
