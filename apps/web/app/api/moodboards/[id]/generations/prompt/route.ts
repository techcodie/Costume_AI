import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** Exactly what would be sent for one framing, built by the API from the board's notes. Free. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const framing = new URL(request.url).searchParams.get('framing') ?? 'whole';
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/generations/prompt?projectId=${session.projectId}&framing=${encodeURIComponent(framing)}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
