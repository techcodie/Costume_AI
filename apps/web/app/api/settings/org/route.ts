import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** Rename the organisation. The one writable setting. PROPOSAL. */
export async function PATCH(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/settings/org', {
    method: 'PATCH',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
