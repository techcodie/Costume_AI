import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../../lib/proxy';

/** The autosave endpoint: `{ valueCm }` sets an override, `{ reset: true }`
 * clears one and recomputes it from the POM's current base and grade. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; pomId: string; sizeLabel: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, pomId, sizeLabel } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/measurement-specifications/${id}/poms/${pomId}/values/${encodeURIComponent(sizeLabel)}`
      + `?projectId=${session.projectId}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
