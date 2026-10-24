import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../../lib/proxy';

/** What a re-parse WOULD do. Writes nothing. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/scripts/${id}/reparse/preview?projectId=${session.projectId}`,
  );
  return NextResponse.json(result.body, { status: result.status });
}
