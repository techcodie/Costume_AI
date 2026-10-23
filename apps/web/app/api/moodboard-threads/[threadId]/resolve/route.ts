import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** Resolve a thread. */
export async function POST(_request: Request, context: { params: Promise<{ threadId: string }> }): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { threadId } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/moodboard-threads/${threadId}/resolve?projectId=${session.projectId}`, { method: 'POST' });
  return NextResponse.json(result.body, { status: result.status });
}
