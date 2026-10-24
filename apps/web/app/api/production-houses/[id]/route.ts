import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** One production house: rename, retire, un-retire, or delete. PROPOSAL — 0074. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/production-houses/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/production-houses/${id}`, {
    method: 'DELETE',
  });
  /*
   * A 204 carries no body. `NextResponse.json(null, { status: 204 })` would
   * write one, which is a protocol violation some clients treat as a parse
   * error — so the no-content case is returned as no content.
   */
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
