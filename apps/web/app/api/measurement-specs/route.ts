import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/** Create only — the list is read server-side on the specs page, same as
 * the roster is read server-side on the characters page. */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session, `/v1/projects/${session.projectId}/measurement-specifications`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
