import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * One picture drawn from the board's notes (0234). Held open while the image
 * service draws, as the AI edit route is — see its note on the timeout.
 */
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

/** `{framing}` only: the words are built by the API from the board's notes, never sent from here. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/moodboards/${id}/generations?projectId=${session.projectId}`, {
    method: 'POST',
    body: JSON.stringify(await request.json()),
  });
  return NextResponse.json(result.body, { status: result.status });
}
