import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../lib/proxy';

/** List this session's project's design requests. The project id never
 * comes from the client — it is the session's, same discipline every other
 * proxy here follows. `?moodboardImageId=` scopes to one reference. */
export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const moodboardImageId = new URL(request.url).searchParams.get('moodboardImageId');
  const query = moodboardImageId === null ? '' : `?moodboardImageId=${encodeURIComponent(moodboardImageId)}`;
  const result = await apiFetch<unknown>(session, `/v1/projects/${session.projectId}/design-requests${query}`);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.json();
  const result = await apiFetch<unknown>(
    session, `/v1/projects/${session.projectId}/design-requests`,
    { method: 'POST', body: JSON.stringify(body) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
