import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** { sha256, mediaType } only — never a storage key. The API derives its own
 * from the org, the board's project, and this hash. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  /* A board of another production (a character's profile opened from the teacher's Characters list) names its
     own production; the API still checks the board is in it, and RLS that it is this organisation's. */
  const asked = new URL(request.url).searchParams.get('projectId');
  const projectId = asked !== null && UUID.test(asked) ? asked : session.projectId;
  const result = await apiFetch<unknown>(session, `/v1/moodboards/${id}/images?projectId=${projectId}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
