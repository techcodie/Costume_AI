import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** Where else this text occurs. An OFFER — a GET, so it cannot write. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  query.set('projectId', session.projectId);
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/tags/propagate?${query.toString()}`);
  return NextResponse.json(result.body, { status: result.status });
}
