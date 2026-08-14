import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/** Presign an upload. Returns a URL the BROWSER puts to — bytes never come here. */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session,
    `/v1/projects/${session.projectId}/uploads`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
