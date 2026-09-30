import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * How far one edge of the body is bent.
 *
 * A PUT on the curve rather than a map in the specification PATCH, for the
 * same reason the ease allowances are addressed per region: a designer bends
 * one edge at a time, and a merged map would make every handle send the whole
 * set so that the later snapshot silently discarded the earlier one's change.
 *
 * `bend: null` returns the curve to its natural shape. Unlike an ease
 * allowance there is no stored neutral to distinguish it from — a curve at
 * rest has no row at all — so zero means the same thing and is honoured the
 * same way, because dragging a handle back to the middle sends one.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; curveKey: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, curveKey } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/curves/${encodeURIComponent(curveKey)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
