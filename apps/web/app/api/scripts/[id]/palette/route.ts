import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../../../lib/proxy';

/**
 * The production's colours, the default this script would propose, and the
 * garments that fall outside — one response, because they are one question.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/palette?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Set the palette. Free — no model call, no image. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/scripts/${id}/palette?projectId=${session.projectId}`, {
    method: 'PUT',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
