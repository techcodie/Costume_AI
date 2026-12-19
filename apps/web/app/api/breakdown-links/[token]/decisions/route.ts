/**
 * POST /api/breakdown-links/<token>/decisions {kind, comment} — a director's
 * decision through the link the costume team sent (0233), passed to the API's
 * public /v1/breakdown-links/:token/decisions. No session is read or sent: the
 * token is the whole credential, and the API decides everything about it.
 */
import { API_BASE } from '../../../../../lib/api';
import { LINK_TOKEN } from '../../../../../lib/breakdown-approval';

export async function POST(request: Request, context: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await context.params;
  if (!LINK_TOKEN.test(token)) return Response.json({ error: 'No breakdown version here, or not one you can open.' }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { kind?: unknown; comment?: unknown } | null;
  const r = await fetch(`${API_BASE}/v1/breakdown-links/${token}/decisions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: body?.kind ?? null, comment: body?.comment ?? null }),
    cache: 'no-store',
  }).catch(() => null);
  if (r === null) return Response.json({ error: 'The decision could not be saved. Try again in a minute.' }, { status: 502 });
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } });
}
