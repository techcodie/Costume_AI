import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** The project's palette and the org's fabric words, for the studio's pickers. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/moodboards/pickers?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
