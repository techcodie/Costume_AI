import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * Append one entry to the breakdown's edit log.
 *
 * The client sends scene IDS — what it has on screen. The API translates them
 * into re-parse-stable refs before storing, so the log survives a revision.
 *
 * A REFUSED MERGE COMES BACK AS 409 with the reason, and the status is passed
 * through untouched. The API refuses non-adjacent selections by simulating the
 * operation against the current breakdown, which means the reason on screen is
 * the same string the apply path produced — there is no second explanation
 * here that could drift from the rule that actually ran.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}/operations?projectId=${session.projectId}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** The log itself, oldest first. Undone entries included — it is an audit trail. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/operations?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
