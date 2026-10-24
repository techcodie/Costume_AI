import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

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
  const result = await apiFetch<unknown>(session, `/v1/moodboards/${id}/images?projectId=${session.projectId}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
