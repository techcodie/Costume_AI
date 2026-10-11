import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * The piece itself — its name, its type, its default fit, its notes.
 *
 * A rename here reaches every scene that uses it, because the name is stored
 * once: a fitting of a piece keeps no name of its own, so there is no
 * propagation step that could be missed.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ identityId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { identityId } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/garment-identities/${identityId}?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Retire a piece. Refused with a 409 while any scene still uses it — the
 * response names those scenes, because "cannot delete" without them sends
 * somebody hunting through a production for fittings they cannot see. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ identityId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { identityId } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/garment-identities/${identityId}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
