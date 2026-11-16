/**
 * Forwards /api/tailor-desk/<rest> to /v1/tailor/<rest> AS THE WORKSHOP
 * (Update 3, Prompt 4b). The workshop's token comes from its own cookie and is
 * never sent to the browser; a member's cookie is never read here.
 *
 * A file passes through as an ATTACHMENT with nosniff, as the member side's
 * does. When the API refuses the token — the link was revoked, or the workshop
 * retired — the cookie is cleared, so the desk shows its way-in page rather
 * than a session that can no longer do anything.
 */
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { API_BASE } from '../../../../lib/api';
import { TAILOR_COOKIE, readTailorSession } from '../../../../lib/tailor-session';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const handle = (method: Method) =>
  async (request: Request, context: { params: Promise<{ rest: string[] }> }): Promise<Response> => {
    const session = await readTailorSession();
    if (session === null) return NextResponse.json({ error: 'no workshop session' }, { status: 401 });
    const { rest } = await context.params;
    const tail = rest.map((part) => encodeURIComponent(part)).join('/');
    let body: string | undefined;
    if (method !== 'GET' && method !== 'DELETE') {
      const text = await request.text();
      body = text === '' ? '{}' : text;
    }
    const upstream = await fetch(`${API_BASE}/v1/tailor/${tail}${new URL(request.url).search}`, {
      method,
      headers: { authorization: `Bearer ${session.token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body }),
      cache: 'no-store',
    }).catch(() => null);
    if (upstream === null) return NextResponse.json({ error: 'The desk could not be reached.' }, { status: 503 });
    if (rest[0] === 'files') {
      if (!upstream.ok) return new Response('not available', { status: upstream.status });
      return new Response(await upstream.arrayBuffer(), {
        status: 200,
        headers: {
          'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
          'content-security-policy': "default-src 'none'; sandbox",
          'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
          'x-content-type-options': 'nosniff',
        },
      });
    }
    const text = upstream.status === 204 ? '' : await upstream.text();
    const response = upstream.status === 204
      ? new NextResponse(null, { status: 204 })
      : new NextResponse(text === '' ? 'null' : text, {
        status: upstream.status, headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
      });
    if (upstream.status === 401) response.cookies.set(TAILOR_COOKIE, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
    return response;
  };

export const GET = handle('GET');
export const POST = handle('POST');
export const PUT = handle('PUT');
export const PATCH = handle('PATCH');
export const DELETE = handle('DELETE');
