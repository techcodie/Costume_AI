/**
 * Forwards /api/assistant/… to /v1/assistant/… — sir's assistant (lib/assistant-contract.ts): the chat corner's
 * `GET config?path=` and `POST chat`, and since 0245 `POST pdf` (an answer as a PDF, passed as its bytes).
 *
 * The same pass-through as catchAll (lib/forward.ts) — the rest of the path and the query as they came, bodies and
 * status codes untouched, a 204 left empty — with two differences, both because these routes are for anybody:
 *
 *   - NO SESSION IS NEEDED, AND NONE IS SENT. catchAll answers a signed-out caller 401, and a visitor on the About
 *     pages has no session; the API lets these two paths through without a token (routes/auth.ts
 *     isPublicAuthPath), so a token would add nothing. The forwarded-for headers go along, as the account route's
 *     public calls send them, so the API sees who is asking.
 *   - NO `projectId` IS ADDED. catchAll adds the session's production; the assistant's `projectId` names a library
 *     project instead, and the customer side leaves it to the API's default (the first project).
 */
import { NextResponse } from 'next/server';

import { API_BASE } from '../../../../lib/api';
import { forwardedHeaders } from '../../../../lib/session-cookies';

type Context = { params: Promise<{ rest?: string[] }> };

async function pass(request: Request, method: 'GET' | 'POST', context: Context): Promise<Response> {
  const { rest = [] } = await context.params;
  const tail = rest.map((part) => encodeURIComponent(part)).join('/');
  const incoming = new URL(request.url);
  let body: string | undefined;
  if (method === 'POST') {
    const text = await request.text();
    body = text === '' ? '{}' : text;
  }
  const upstream = await fetch(`${API_BASE}/v1/assistant${tail === '' ? '' : `/${tail}`}${incoming.search}`, {
    method,
    headers: forwardedHeaders(request),
    ...(body === undefined ? {} : { body }),
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.json({ error: 'The assistant could not be reached. Try again.' }, { status: 503 });
  // A 204 carries no body; writing `null` into one is a protocol violation.
  if (upstream.status === 204) return new Response(null, { status: 204 });
  // 0245: an answer as a PDF (POST pdf) passes as the bytes it is, never through JSON.
  if ((upstream.headers.get('content-type') ?? '').startsWith('application/pdf')) {
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: { 'content-type': 'application/pdf', 'content-disposition': upstream.headers.get('content-disposition') ?? 'inline', 'cache-control': 'no-store' },
    });
  }
  const text = await upstream.text();
  let answer: unknown;
  try {
    answer = text === '' ? null : JSON.parse(text);
  } catch {
    answer = { error: 'The assistant answered with something that could not be read. Try again.' };
  }
  return NextResponse.json(answer, { status: upstream.status });
}

export const GET = (request: Request, context: Context): Promise<Response> => pass(request, 'GET', context);
export const POST = (request: Request, context: Context): Promise<Response> => pass(request, 'POST', context);
