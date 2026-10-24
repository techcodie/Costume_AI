import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** Scenes OF ONE SCRIPT. There is deliberately no project-wide equivalent. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of ['limit', 'cursor']) {
    const value = incoming.get(key);
    if (value !== null) query.set(key, value);
  }
  query.set('projectId', session.projectId);
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/scenes?${query.toString()}`);
  return NextResponse.json(result.body, { status: result.status });
}
