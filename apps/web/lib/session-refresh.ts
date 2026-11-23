/**
 * TRADING THE REFRESH COOKIE FOR A TOKEN — for middleware.ts (Update 5,
 * Prompt 6; the refusal rule, Prompt 19).
 *
 * ONLY THE API'S 401 IS A REFUSAL. A 429 (this source is cooling down) or a
 * 5xx (the API is down) says nothing about the token, so the cookie stays and
 * the next request tries again. Clearing it on any failure signed people out
 * for a hiccup — and because every refresh arrived from the web server's own
 * address, a few expired sessions could put that one address into the API's
 * backoff and sign everybody out at once. The visitor's forwarded address now
 * travels with the refresh, as it does with the sign-in.
 *
 * No Next imports here, so the rule can be tested on its own
 * (tests/session-refresh.test.ts).
 */
import { REQUEST_ID_HEADER } from './request-id';

export type Refreshed = { kind: 'token'; token: string; maxAge: number } | { kind: 'refused' } | null;

/**
 * The edge's view of the visitor, passed on as `app/api/login/route.ts` passes
 * it. Whether the API believes it is the API's decision (TRUSTED_PROXY_HOPS).
 */
export function forwarded(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ['x-forwarded-for', 'x-forwarded-proto']) {
    const value = headers.get(name);
    if (value !== null) out[name] = value;
  }
  return out;
}

export async function refreshSession(input: {
  apiBase: string;
  /** The request's token cookie: with one, there is nothing to refresh. */
  token: string | undefined;
  refresh: string | undefined;
  headers: Headers;
  requestId: string;
}): Promise<Refreshed> {
  if (input.token || input.refresh === undefined || input.refresh === '') return null;
  const upstream = await fetch(`${input.apiBase}/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [REQUEST_ID_HEADER]: input.requestId, ...forwarded(input.headers) },
    body: JSON.stringify({ refreshToken: input.refresh }),
    cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return null;
  // The token is no good: the session ends here.
  if (upstream.status === 401) return { kind: 'refused' };
  // Anything else that failed (429, 5xx) is the API's state, not the token's: keep the cookie, try next time.
  if (!upstream.ok) return null;
  const answer = await upstream.json() as { token: string; expiresInSeconds?: number };
  return { kind: 'token', token: answer.token, maxAge: answer.expiresInSeconds ?? 7200 };
}
