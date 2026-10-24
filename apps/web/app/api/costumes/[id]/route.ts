import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * One costume, fresh.
 *
 * Exists because `PATCH` below replaces `config` WHOLESALE rather than merging
 * it. Anything writing one field of it has to send the rest back untouched, so
 * it has to read the current value immediately before writing.
 *
 * That reading used to be described as what PREVENTED a concurrent edit being
 * discarded. It never was — a read followed by a write still has a gap, and
 * the discard was silent when it happened. The `version` the read returns is
 * what prevents it now, by being handed back on the write and compared. This
 * endpoint is how a writer gets both the sibling keys and that token.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/costumes/${id}?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(session, `/v1/costumes/${id}?projectId=${session.projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * 204 carries no body, and `NextResponse.json(null)` on one is a body — which
 * the browser then fails to parse on an otherwise successful delete.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/costumes/${id}?projectId=${session.projectId}`,
    { method: 'DELETE' },
  );
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
