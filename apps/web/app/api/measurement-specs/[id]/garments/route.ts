import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * Add a garment to a costume.
 *
 * Returns the WHOLE specification rather than the created garment, which is
 * deliberate: adding the first explicit garment to a specification that already
 * had a costume carries that costume across in the same transaction, so the
 * response is the only thing that can tell the client what the list now is.
 * Sending back just the new row would leave the editor to guess at a second
 * garment it never asked to create.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/garments?projectId=${session.projectId}`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
