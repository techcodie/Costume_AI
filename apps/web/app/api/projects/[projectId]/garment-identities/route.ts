import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * THE WARDROBE OF ONE PRODUCTION — every recurring costume piece it owns.
 *
 * Project-scoped rather than org-scoped, because a jacket recurs across the
 * scenes of one film and not across films. This is the list the "add an
 * existing garment" picker reads.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { projectId } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/projects/${projectId}/garment-identities`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Create a piece. It exists in the production from this moment and is used by
 * no scene until one adds it — those are two acts, and keeping them apart is
 * what stops "add to this scene" from minting a new jacket every time. */
export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { projectId } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/projects/${projectId}/garment-identities`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
