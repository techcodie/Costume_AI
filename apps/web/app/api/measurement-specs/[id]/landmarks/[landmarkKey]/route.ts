import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * WHERE ONE LANDMARK WAS MOVED TO.
 *
 * Addressed per landmark for the same reason a curve and a custom point are:
 * dragging the axis moves twenty-two of them at once, and the browser writes
 * whichever are dirty. A merged map would make every drag send the whole body
 * so that the later snapshot discarded the earlier one's change.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; landmarkKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, landmarkKey } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/landmarks/${encodeURIComponent(landmarkKey)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * PUT ONE LANDMARK BACK TO STANDARD, which is to remove its row. There is no
 * payload that means "reset": a landmark at its standard position has no row,
 * so that "where the model puts it" and "deliberately at the default" cannot
 * read the same.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; landmarkKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, landmarkKey } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/landmarks/${encodeURIComponent(landmarkKey)}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
