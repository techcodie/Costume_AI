import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * A garment's EXTRA condition states.
 *
 * The API routes have existed since the table did; nothing in the web app
 * called them, so a state could only be created with `curl`. A read path that
 * renders a marker for something no screen can produce shows an empty field
 * forever and reads as a feature that does not work.
 *
 * Free — a state is a record of a decision, not a model call.
 */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/states?projectId=${session.projectId}`, {
    method: 'PUT',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}

/**
 * Remove one. Deleting a state is as much a decision as creating it — a blood
 * double nobody is building should stop being budgeted for.
 *
 * The three identifiers travel as a query string because that is what the API
 * route reads, and they are forwarded verbatim rather than rebuilt: a proxy
 * that reassembles a key is a second place the key can be got wrong.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  query.set('projectId', session.projectId);
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}/states?${query.toString()}`,
    { method: 'DELETE' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
