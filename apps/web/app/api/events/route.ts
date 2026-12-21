/**
 * /api/events → GET /v1/events, streamed (Update 5, Prompt 2c).
 *
 * The browser never holds the API token, so the stream is proxied from the
 * same origin with the session's credentials. The upstream body is passed
 * through as it arrives — no buffering, no compression — so each event reaches
 * the page when the API writes it. When the stream cannot be opened the
 * status and the API's sentence pass through, and `useEvents` falls back to
 * polling. An API with no live updates (no Redis) answers 204, passed on as
 * 204: the browser closes the EventSource without an error and the page polls.
 */
import { API_BASE } from '../../../lib/api';
import { readSession } from '../../../lib/proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return Response.json({ error: 'no session' }, { status: 401 });
  let upstream: Response;
  try {
    upstream = await fetch(`${API_BASE}/v1/events`, {
      headers: { authorization: `Bearer ${session.token}`, 'x-org-id': session.orgId, accept: 'text/event-stream' },
      signal: request.signal,
      cache: 'no-store',
    });
  } catch {
    return Response.json({ error: 'live updates could not be reached — pages refresh every 30 seconds instead' }, { status: 503 });
  }
  if (upstream.status === 204) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  if (!upstream.ok || upstream.body === null) {
    const text = await upstream.text().catch(() => '');
    return new Response(text, { status: upstream.ok ? 502 : upstream.status, headers: { 'content-type': 'application/json' } });
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      connection: 'keep-alive',
    },
  });
}
