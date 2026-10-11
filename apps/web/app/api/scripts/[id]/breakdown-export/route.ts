import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The master breakdown, in one response.
 *
 * ONE call rather than four on purpose. The printed sheet must show a story
 * day and the heading fraction that says whether to trust it side by side
 * (`docs/story-day.md` §8(c)); assembling those from separate requests would
 * let a page render a day from one response and its trust figure from another,
 * and a revision between the two would make the pairing quietly false.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}/breakdown-export?projectId=${session.projectId}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
