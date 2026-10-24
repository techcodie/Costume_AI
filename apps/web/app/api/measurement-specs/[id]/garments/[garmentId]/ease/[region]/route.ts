import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../../lib/proxy';

/**
 * One GARMENT's allowance for one region.
 *
 * The same shape as the specification-level route, and for the same reason: a
 * PUT per region, so two ease fields edited inside one autosave window cannot
 * overwrite each other. What differs is whose allowance it is — a shirt's chest
 * and a jacket's chest are two numbers about one chest.
 *
 * `easeCm: null` clears the override back to the fit profile's own answer,
 * which is a different state from a stored `0`.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; garmentId: string; region: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, garmentId, region } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/garments/${garmentId}/ease/${encodeURIComponent(region)}`
      + `?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
