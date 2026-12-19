/**
 * POST /api/breakdown-links/<token>/opened — the director's page, running in a
 * browser, says the link was opened (0233); passed to the API's public
 * /v1/breakdown-links/:token/opened. The token is the whole credential and no
 * session is ever sent on. The API keeps the first opening and ignores the rest.
 *
 * THE COSTUME TEAM CHECKING ITS OWN LINK IS NOT THE DIRECTOR OPENING IT, and
 * this is the one place that can tell. The session cookies are sameSite
 * strict: a link clicked in webmail or a chat site renders the page without
 * them, so the render cannot know whose browser it is. This request is a
 * same-origin fetch from that page and carries them. A session for the studio
 * that made the link answers 204 and records nothing.
 */
import type { NextRequest } from 'next/server';

import { API_BASE, SESSION_COOKIE } from '../../../../../lib/api';
import { LINK_TOKEN, teamHoldsLink } from '../../../../../lib/breakdown-approval';

export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await context.params;
  if (!LINK_TOKEN.test(token)) return Response.json({ error: 'No breakdown version here, or not one you can open.' }, { status: 404 });
  const session = { token: request.cookies.get(SESSION_COOKIE.token)?.value, org: request.cookies.get(SESSION_COOKIE.org)?.value };
  if (teamHoldsLink(session, token)) return new Response(null, { status: 204 });
  const r = await fetch(`${API_BASE}/v1/breakdown-links/${token}/opened`, { method: 'POST', cache: 'no-store' }).catch(() => null);
  if (r === null) return Response.json({ error: 'The opening could not be recorded.' }, { status: 502 });
  if (r.status === 204) return new Response(null, { status: 204 });
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } });
}
