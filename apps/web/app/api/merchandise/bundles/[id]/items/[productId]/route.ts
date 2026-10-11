import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

/** Remove a member — never deletes the product or any of its designs,
 * only this one membership row. See `merchandise.ts`'s own route. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; productId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, productId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/merchandise/bundles/${id}/items/${productId}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
