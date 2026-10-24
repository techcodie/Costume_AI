import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * Same proxy-hop timeout the analyse route documents at length — POST here
 * generates images, which is the slowest thing this product does per request.
 * See that route for why 60.
 */
export const maxDuration = 60;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/images?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Generate ONE garment image. $0.0532 a press — see the ceilings in the response. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/images?projectId=${session.projectId}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}
