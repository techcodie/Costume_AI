import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/** The cast of the session's project. The roster comes from the parser, not from a form. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/characters`);
  return NextResponse.json(result.body, { status: result.status });
}
