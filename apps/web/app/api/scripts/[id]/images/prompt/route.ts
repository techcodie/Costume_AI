import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** The prompt the server WOULD send. Costs nothing and generates nothing. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  query.set('projectId', session.projectId);
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/images/prompt?${query.toString()}`);
  return NextResponse.json(result.body, { status: result.status });
}
