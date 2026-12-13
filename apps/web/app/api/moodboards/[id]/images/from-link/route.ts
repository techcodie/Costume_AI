import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** Passed through as it was; the server answers 410 — Pinterest pictures are not copied (apps/api/src/moodboards/pinterest-policy.ts). */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/moodboards/${id}/images/from-link?projectId=${session.projectId}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
