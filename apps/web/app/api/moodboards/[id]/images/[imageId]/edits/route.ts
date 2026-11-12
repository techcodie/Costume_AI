import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../../../lib/proxy';

/**
 * Same proxy-hop timeout the analyse route documents at length — POST here
 * holds an image edit open through the same image provider as Scene Studio's
 * images route. See the analyse route for why 60.
 */
export const maxDuration = 60;

type Context = { params: Promise<{ id: string; imageId: string }> };

/** Every AI version of the image and its back view, newest first. */
export async function GET(_request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/moodboards/${id}/images/${imageId}/edits?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Apply the pins with AI. The click's Idempotency-Key is forwarded so a retry never pays twice. */
export async function POST(request: Request, context: Context): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id, imageId } = await context.params;
  const key = request.headers.get('idempotency-key');
  const result = await apiFetch<unknown>(
    session,
    `/v1/moodboards/${id}/images/${imageId}/edits?projectId=${session.projectId}`,
    {
      method: 'POST',
      body: JSON.stringify(await request.json()),
      headers: key === null ? {} : { 'idempotency-key': key },
    },
  );
  return NextResponse.json(result.body, { status: result.status });
}
