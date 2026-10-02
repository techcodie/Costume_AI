// Node runtime: this forwards to the API and sets cookies.
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { API_BASE, SESSION_COOKIE } from '../../../lib/api';

/**
 * The browser's half of signing in.
 *
 * The credential is checked by the API — this only forwards it and turns the
 * answer into cookies. Two reasons it is not checked here: the JWT is minted
 * where the secret belongs, and one place minting tokens is better than two.
 * The dev shim used to mint its own, which is exactly how the free path became
 * the real one.
 *
 * ── THE PASSWORD IS NOT LOGGED, NOT CACHED, AND NOT RETURNED ──
 *
 * It exists in this function's scope for one `fetch` and nowhere else. The
 * response body the browser gets back carries no token either: the token goes
 * into an HttpOnly cookie, so script on the page cannot read it, which is the
 * whole reason for a cookie rather than localStorage.
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

  const upstream = await fetch(`${API_BASE}/v1/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      /*
       * FORWARDED SO THE API CAN SEE THE REAL CONNECTION. It decides both the
       * throttle key and whether the cookie may carry `Secure`, and it can
       * only do that if it knows what reached the edge. Whether it BELIEVES
       * these is its own decision, governed by TRUSTED_PROXY_HOPS — this tier
       * passes them on rather than ruling on them.
       */
      ...(request.headers.get('x-forwarded-for') === null
        ? {} : { 'x-forwarded-for': request.headers.get('x-forwarded-for') as string }),
      ...(request.headers.get('x-forwarded-proto') === null
        ? {} : { 'x-forwarded-proto': request.headers.get('x-forwarded-proto') as string }),
    },
    body: JSON.stringify({ email: input['email'], password: input['password'] }),
  }).catch(() => null);

  if (upstream === null) {
    return NextResponse.json({ error: 'the sign-in service is unreachable' }, { status: 503 });
  }

  const answer = await upstream.json().catch(() => ({})) as {
    token?: string; orgId?: string; projectId?: string;
    expiresInSeconds?: number; secure?: boolean; error?: string;
  };

  if (!upstream.ok || typeof answer.token !== 'string') {
    /*
     * THE UPSTREAM STATUS AND BODY, PASSED THROUGH UNCHANGED. Rewriting them
     * here would create a second vocabulary for failure, and the two would
     * drift until one of them said something the other did not mean. The API
     * already answers every failure identically; this must not add nuance.
     */
    return NextResponse.json(
      { error: answer.error ?? 'email or password is incorrect' },
      { status: upstream.status },
    );
  }

  const response = NextResponse.json({ ok: true });
  /*
   * ── COOKIE ATTRIBUTES ──
   *
   * httpOnly   script cannot read the token, so an XSS cannot exfiltrate it
   * sameSite   Strict — nothing in this product is entered from another site,
   *            and Strict is the only value that does not send the cookie on a
   *            cross-site request at all. The visible cost is real: following
   *            an external link in shows signed-out until the next navigation.
   * path       '/' and no Domain — no Domain means host-only, so the cookie is
   *            never sent to a sibling subdomain that might not be ours
   * maxAge     THE SAME NUMBER AS THE TOKEN'S exp. A cookie outliving its
   *            token gives silent 401s; a token outliving its cookie leaves a
   *            live credential nobody cleared.
   * secure     decided by the API from the CONNECTION, never from NODE_ENV
   */
  const maxAge = typeof answer.expiresInSeconds === 'number'
    ? answer.expiresInSeconds : 2 * 60 * 60;
  const shared = {
    httpOnly: true,
    sameSite: 'strict' as const,
    path: '/',
    maxAge,
    secure: answer.secure === true,
  };
  response.cookies.set(SESSION_COOKIE.token, answer.token, shared);
  response.cookies.set(SESSION_COOKIE.org, answer.orgId ?? '', shared);
  response.cookies.set(SESSION_COOKIE.project, answer.projectId ?? '', shared);
  return response;
}
