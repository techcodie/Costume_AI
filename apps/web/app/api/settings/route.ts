import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * Settings. PROPOSAL — routes in `apps/api/src/routes/settings.ts`.
 *
 * The session is what pins one production, so the project id is attached here
 * rather than guessed upstream: the API has a user and an org and no project.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(
    session, `/v1/settings?projectId=${session.projectId}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
