import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * §5 — the costumes that cross a story day, as QUESTIONS.
 *
 * The response carries `asserts: "nothing"`, which is not decoration: it is the
 * measured fact that the one assertive shape occurs 0 of 22 times on the corpus
 * and 0 of 10 on the real scripts. See `docs/story-day.md` §5.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/continuity?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
