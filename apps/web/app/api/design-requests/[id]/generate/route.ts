import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** Generate a concept — 201 with the concept, 503 if no provider is
 * configured (the honest unavailable state, never a faked result), 502 if
 * the provider declined, 400 if there is nothing to generate from. Every
 * status the API route can send is passed straight through; this proxy
 * invents no outcome of its own. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session,
    `/v1/design-requests/${id}/generate?projectId=${session.projectId}`,
    { method: 'POST' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
