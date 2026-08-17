import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * The production's own rates.
 *
 * THE PROJECT COMES FROM THE SESSION, not from the client. The id is in an
 * httpOnly cookie the browser cannot read, and resolving it here means a page
 * cannot ask for another project's rates by changing a number in a URL — the
 * same reason the org id is a header this proxy adds rather than a parameter
 * the client supplies.
 */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/rate-card`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Appends a new VERSION. Never edits — old estimates stay reproducible. */
export async function PUT(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/rate-card`, {
    method: 'PUT', body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
