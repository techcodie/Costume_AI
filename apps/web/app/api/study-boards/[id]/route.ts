import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * One study board. The id is checked to BE an id before it is put into a path:
 * a segment such as `..` would otherwise walk the forwarded request to a
 * different API route, outside the project this session pins.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ id: string }> };

async function forward(context: Context, init: RequestInit = {}): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'study board id must be a uuid' }, { status: 400 });
  const result = await apiFetch<unknown>(
    session, `/v1/study-boards/${id}?projectId=${session.projectId}`, init,
  );
  // A 204 has no body to re-send, and NextResponse.json would invent one.
  if (result.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(result.body, { status: result.status });
}

export async function GET(_request: Request, context: Context): Promise<Response> {
  return forward(context);
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'the request body must be JSON' }, { status: 400 });
  }
  return forward(context, { method: 'PATCH', body: JSON.stringify(body) });
}

export async function DELETE(_request: Request, context: Context): Promise<Response> {
  return forward(context, { method: 'DELETE' });
}
