import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * Which stages this script has reached.
 *
 * Derived on read from data that already exists — there is no stored step
 * counter, because a counter would be a second copy of what the tables say and
 * would drift the first time somebody deleted something.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/stages?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
