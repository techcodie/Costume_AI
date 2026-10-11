import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(session, `/v1/merchandise/bundles/${id}?projectId=${session.projectId}`);
  return NextResponse.json(result.body, { status: result.status });
}

/** Rename / re-describe — true partial-update semantics, same convention
 * `PATCH /v1/merchandise/designs/:id` already uses. Membership changes go
 * through the dedicated `items` routes, never through this one. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json();
  const result = await apiFetch<unknown>(session, `/v1/merchandise/bundles/${id}?projectId=${session.projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  const result = await apiFetch<unknown>(
    session, `/v1/merchandise/bundles/${id}?projectId=${session.projectId}`, { method: 'DELETE' },
  );
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}
