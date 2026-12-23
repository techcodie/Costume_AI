/**
 * Forwards /api/assistant/… to /v1/assistant/… — sir's assistant (lib/assistant-contract.ts): the chat corner's
 * `GET config?path=` and `POST chat`, and since 0245 `POST pdf` (an answer as a PDF, passed as its bytes).
 *
 * The same pass-through as catchAll (lib/forward.ts) — the rest of the path and the query as they came, bodies and
 * status codes untouched, a 204 left empty — with two differences, both because these routes are for anybody:
 *
 *   - NO SESSION IS NEEDED. catchAll answers a signed-out caller 401, and a visitor on the About pages has no
 *     session; the API lets these two paths through without a token (routes/auth.ts isPublicAuthPath). A signed-in
 *     member's session goes along when there is one, and a visitor's random id (`x-assistant-visitor`), only so a
 *     question can be saved in its asker's chat (0244, lib/assistant-chats-contract.ts). Since 0247 the session also
 *     says who is asking — a member, or staff — and the API, not this proxy, decides from it what may be searched.
 *     The forwarded-for headers go along, as the account route's public calls send them, so the API sees who is
 *     asking.
 *   - NO `projectId` IS ADDED. catchAll adds the session's production; the assistant's `projectId` names a library
 *     project instead, and the customer side leaves it to the API's default (the first project).
 */
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { API_BASE, SESSION_COOKIE } from '../../../../lib/api';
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
  const headers = forwardedHeaders(request);
  const visitor = request.headers.get('x-assistant-visitor');
  if (visitor !== null) headers['x-assistant-visitor'] = visitor;
  const token = (await cookies()).get(SESSION_COOKIE.token)?.value;
  if (token !== undefined && token !== '') headers['authorization'] = `Bearer ${token}`;
  const upstream = await fetch(`${API_BASE}/v1/assistant${tail === '' ? '' : `/${tail}`}${incoming.search}`, {
    method,
    headers,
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
