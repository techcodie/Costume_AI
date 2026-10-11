import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../../lib/proxy';

/**
 * THE RUNNING JOB, for the progress count.
 *
 * A separate route because the sibling `GET /analyse` proxies to
 * `/analyse/estimate` — what a run WOULD cost, before it starts. The first
 * version of the progress poller called that one and would have polled the
 * estimate forever while showing nothing: same URL, same 200, entirely
 * different object, and the count would simply never have moved.
 *
 * Found by pointing a measurement at it and getting `scope: "missing"` back
 * where a job was expected.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/analyse?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
