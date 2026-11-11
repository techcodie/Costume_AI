import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

type Context = { params: Promise<{ id: string; imageId: string }> };

/** Threads on the image and its back view; `?status=open|resolved|all`. */
export async function GET(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const status = new URL(request.url).searchParams.get('status') ?? 'all';
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/threads?projectId=${session.projectId}&status=${encodeURIComponent(status)}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** `{ anchor, body }` — start a thread. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/moodboards/${id}/images/${imageId}/threads?projectId=${session.projectId}`,
    { method: 'POST', body: JSON.stringify(await request.json()) },
  );
  return NextResponse.json(result.body, { status: result.status });
}
