import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** Unassign one vendor from one costume. PROPOSAL — 0072. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; assignmentId: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, assignmentId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}/vendor-assignments/${assignmentId}`, { method: 'DELETE' },
  );
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
