import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * One region's ease allowance.
 *
 * A PUT on the region rather than a field in the specification PATCH, so two
 * ease controls edited close together cannot overwrite one another — a merged
 * map would make every control send the whole set, and the later snapshot
 * would silently discard the earlier one's change.
 *
 * `easeCm: null` in the body CLEARS the override and returns the region to the
 * fit profile's own allowance. That is a different state from `0`, which is a
 * stored "this garment has no allowance here", so there is no DELETE here:
 * both outcomes are one write with a different value.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; region: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, region } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/ease/${encodeURIComponent(region)}?projectId=${session.projectId}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
