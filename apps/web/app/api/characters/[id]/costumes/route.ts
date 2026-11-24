import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  /* A page that shows a production names it (the look reviews, for a production other than
     the current one); otherwise the current production. The API checks the character is in it. */
  const named = new URL(request.url).searchParams.get('projectId');
  const projectId = named !== null && named !== '' ? named : session.projectId;
  const result = await apiFetch<unknown>(session, `/v1/characters/${id}/costumes?projectId=${encodeURIComponent(projectId)}`);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(session, `/v1/characters/${id}/costumes?projectId=${session.projectId}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
