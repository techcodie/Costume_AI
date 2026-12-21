/**
 * Forwards /api/speech to /v1/speech: a piece of an answer, read aloud in the natural voice (lib/speaker.ts asks).
 *
 * `apiFetch` parses JSON, so this goes direct: a 200 is MP3 bytes, and running them through a JSON reader would
 * corrupt them silently. Anything else is the API's JSON (the switch's sentence, a limit, a failure), passed through
 * as it came, so the page can say which.
 *
 * It holds a model call open, so it declares its own duration (unit/long-routes-declare-a-duration.test.ts).
 */
import { headers as requestHeaders } from 'next/headers';
import { NextResponse } from 'next/server';

import { readSession } from '../../../lib/proxy';
import { REQUEST_ID_HEADER } from '../../../lib/request-id';

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const body = await request.text();
  const base = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
  const requestId = (await requestHeaders()).get(REQUEST_ID_HEADER);
  let upstream: Response;
  try {
    upstream = await fetch(`${base}/v1/speech`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId, 'content-type': 'application/json',
        ...(requestId === null ? {} : { [REQUEST_ID_HEADER]: requestId }),
      },
      body: body === '' ? '{}' : body,
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ error: 'The API did not answer.' }, { status: 502 });
  }
  const type = upstream.headers.get('content-type') ?? '';
  if (upstream.ok && type.startsWith('audio/')) {
    return new Response(await upstream.arrayBuffer(), {
      status: 200,
      headers: { 'content-type': type, 'cache-control': 'no-store' },
    });
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const retry = upstream.headers.get('retry-after');
  if (retry !== null) headers['retry-after'] = retry;
  return new Response(await upstream.text(), { status: upstream.ok ? 502 : upstream.status, headers });
}
