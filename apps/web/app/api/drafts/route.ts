import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * The DRAFTS in this project, newest first.
 *
 * This route used to return the project's scenes, which was the bug: a project
 * holds every draft ever uploaded, so it returned the union across scripts. It
 * now lists the scripts themselves — the thing the switcher needs — and scenes
 * are fetched per script.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/scripts`);
  return NextResponse.json(result.body, { status: result.status });
}
