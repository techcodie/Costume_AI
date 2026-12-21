import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The heading corrections whose scene this breakdown no longer has — a
 * re-parse rewrote it, or a merge folded it away. Resolved corrections ride on
 * each scene as `headingCorrection`; these are the ones drawn nowhere, so the
 * page can say so rather than let them vanish.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/heading-corrections?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
