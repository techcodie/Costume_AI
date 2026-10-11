import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

/** Reorder — takes the COMPLETE list of this bundle's own product ids, in
 * the desired order. See `merchandise.ts`'s own route for why a partial
 * list (one dropped or one added) is refused rather than silently
 * reconciled. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session, `/v1/merchandise/bundles/${id}/items/order?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
