import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * What a run would cost, and over how many scenes — BEFORE it runs.
 *
 * `scope=missing` is the ungenerated and invalidated scenes; `scope=all` is
 * every scene in the current breakdown. Both counts come back either way so
 * the UI can offer the choice without a second round trip.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const q = new URL(request.url).searchParams;
  const scope = q.get('scope') ?? 'missing';
  const scene = q.get('scene') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/analyse/estimate?scope=${encodeURIComponent(scope)}`
    + (scene === '' ? '' : `&scene=${encodeURIComponent(scene)}`),
  );
  return NextResponse.json(result.body, { status: result.status });
}

/** Run it. Spends money; the caller has already been shown how much. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const q = new URL(request.url).searchParams;
  const scope = q.get('scope') ?? 'missing';
  const scene = q.get('scene') ?? '';
  const result = await apiFetch<unknown>(
    session,
    `/v1/scripts/${id}/analyse?scope=${encodeURIComponent(scope)}`
    + (scene === '' ? '' : `&scene=${encodeURIComponent(scene)}`),
    { method: 'POST' },
  );
  return NextResponse.json(result.body, { status: result.status });
}
