import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** One product with its collection and project context — the breadcrumb a
 * customiser page reads from, in one call. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/merchandise/products/${id}?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
