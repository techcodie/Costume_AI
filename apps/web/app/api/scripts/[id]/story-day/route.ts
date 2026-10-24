import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The story-day corrections a PERSON has recorded, resolved against this parse.
 *
 * The rule itself is not fetched — it runs in the browser, in the parser
 * package, over times the parse already resolved. What comes from here is the
 * part the browser cannot do: turning a stored `p:`/`m:`/`a:` key into a scene
 * in the breakdown on screen, and naming the corrections that no longer resolve
 * to one.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/story-day?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}
