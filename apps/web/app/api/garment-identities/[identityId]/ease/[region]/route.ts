import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * A PIECE'S OWN ALLOWANCE FOR ONE REGION — the tier between a scene's override
 * and the fit profile's table.
 *
 * A PUT per region for the same reason every other ease route is one: two
 * fields edited inside one autosave window must not overwrite each other.
 * `easeCm: null` clears it and returns the region to the profile's answer,
 * which is a different state from `0`.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ identityId: string; region: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { identityId, region } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/garment-identities/${identityId}/ease/${encodeURIComponent(region)}?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
