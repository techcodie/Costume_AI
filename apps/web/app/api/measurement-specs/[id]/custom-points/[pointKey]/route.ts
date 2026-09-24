import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * ONE POINT A DESIGNER PUT ON THE BODY.
 *
 * Addressed by the id the browser minted for it, for the same reason a curve
 * is addressed by its key: a designer moves one marker at a time and the panel
 * autosaves as they drag, so a write carrying the whole list is where the
 * second snapshot silently discards the first.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; pointKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, pointKey } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/custom-points/${encodeURIComponent(pointKey)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Only ever the one point named. There is no bulk clear, because the panel
 * has none — a point is removed one at a time by its own row's control. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; pointKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, pointKey } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/custom-points/${encodeURIComponent(pointKey)}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
