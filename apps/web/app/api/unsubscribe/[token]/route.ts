/**
 * POST /api/unsubscribe/<token> {on} — the unsubscribe page's button, passed to
 * the API's public /v1/marketing/unsubscribe/:token. No session is read or
 * sent: the token is the whole credential.
 */
import { API_BASE } from '../../../../lib/api';

export async function POST(request: Request, context: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await context.params;
  if (!/^[0-9a-f]{32}$/.test(token)) return Response.json({ error: 'This link is not one of ours.' }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { on?: unknown } | null;
  const r = await fetch(`${API_BASE}/v1/marketing/unsubscribe/${token}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: body?.on === true }), cache: 'no-store',
  }).catch(() => null);
  if (r === null) return Response.json({ error: 'This could not be saved. Try again in a minute.' }, { status: 502 });
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } });
}
