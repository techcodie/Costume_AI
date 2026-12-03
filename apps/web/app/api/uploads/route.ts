import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Presign an upload. Returns a URL the BROWSER puts to — bytes never come here. */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json() as Record<string, unknown>;
  /* `projectId` names the production the file belongs to when it is not the one the session is in (a
     character of another production, opened from the teacher's Characters list). The API checks it is
     this organisation's; it is never sent on. */
  const { projectId: asked, ...rest } = body;
  const projectId = typeof asked === 'string' && UUID.test(asked) ? asked : session.projectId;
  const result = await apiFetch<unknown>(
    session,
    `/v1/projects/${projectId}/uploads`,
    { method: 'POST', body: JSON.stringify(rest) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
