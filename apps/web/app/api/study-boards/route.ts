import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/** This session's project's study boards. The project id never comes from the
 * client — it is the session's, the same as every other proxy here. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/study-boards`);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'the request body must be JSON' }, { status: 400 });
  }
  const result = await apiFetch<unknown>(
    session, `/v1/projects/${session.projectId}/study-boards`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
