/**
 * A FRESH TOKEN FROM THE REFRESH COOKIE — Update 5, Prompt 6.
 *
 * The JWT lives two hours and its cookie the same; the session behind it
 * lives 30 days. When a request arrives with the refresh cookie and no token,
 * this trades the refresh for a new token at the API (`/v1/auth/refresh`),
 * sets it, and lets the request through carrying it — so the page renders
 * signed in instead of asking for a password every two hours. A refused
 * refresh (revoked, expired) clears it, and the page shows signed out. Only
 * the API's 401 is a refusal; a 429 or a 5xx keeps the cookie for the next
 * request (lib/session-refresh.ts says why).
 *
 * ── AND EVERY PAGE'S CONTENT-SECURITY-POLICY — Update 5, Prompt 19.2 ──
 *
 * Each page gets lib/csp.ts's policy with a fresh nonce. The policy is set on
 * the REQUEST as well as the response, because that is where Next reads the
 * nonce from to stamp its own scripts; app/layout.tsx reads `x-nonce` for the
 * theme script. Routes under /api/ answer JSON and files, never pages, and the
 * two file routes set their own sandboxing policy, so the page policy is not
 * put on them.
 *
 * ── AND WHO MAY FRAME A WEBSITE'S CHAT — 0242 ──
 *
 * Every page may be framed by this app alone, except /embed/<siteId>: the chat corner a website shows in its own
 * pages (public/embed.js). That one may also be framed by the website's own origins, read from the API for each
 * request (`GET /v1/sites/<siteId>/frame`), and by nobody else: an unknown, paused or unpublished website, or an
 * API that does not answer, leaves this app alone.
 *
 * ── AND EVERY REQUEST'S ID — Update 5, Prompt 19.3 ──
 *
 * Every request, pages and /api/ alike, gets an id (lib/request-id.ts) on the
 * request and on the response; the API logs under the same id.
 */
import { NextResponse, type NextRequest } from 'next/server';

import { contentSecurityPolicy, cspConfigOrNarrowest, newNonce } from './lib/csp';
import { REQUEST_ID_HEADER, requestIdFor } from './lib/request-id';
import { refreshSession } from './lib/session-refresh';

const API_BASE = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
const TOKEN = 'costume_token';
const REFRESH = 'costume_refresh';
/** These set and clear the session themselves (Prompt 6); the refresh below never runs for them. */
const SESSION_ROUTES = /^\/api\/(account|login)(\/|$)/;
/** A website's chat corner (0242), by its public id. */
const EMBED = /^\/embed\/(site_[0-9a-f]{32})\/?$/;

/** The website's own origins, which may frame its chat corner; none when it is not there to frame, or unknown. */
async function framers(siteId: string, requestId: string): Promise<string[]> {
  try {
    const r = await fetch(`${API_BASE}/v1/sites/${siteId}/frame`, { headers: { [REQUEST_ID_HEADER]: requestId }, cache: 'no-store' });
    if (!r.ok) return [];
    const body: unknown = await r.json();
    const origins = typeof body === 'object' && body !== null ? (body as { origins?: unknown }).origins : undefined;
    return Array.isArray(origins) ? origins.filter((o): o is string => typeof o === 'string') : [];
  } catch {
    return [];
  }
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const requestId = requestIdFor(request.headers.get(REQUEST_ID_HEADER));
  const refreshed = SESSION_ROUTES.test(request.nextUrl.pathname) ? null : await refreshSession({
    apiBase: API_BASE,
    token: request.cookies.get(TOKEN)?.value,
    refresh: request.cookies.get(REFRESH)?.value,
    headers: request.headers,
    requestId,
  });
  // The new token rides on this request too, so the page it is for renders signed in.
  if (refreshed?.kind === 'token') request.cookies.set(TOKEN, refreshed.token);

  // Copied AFTER the refresh, so a refreshed token's cookie is in the copy.
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  let policy: string | null = null;
  if (!request.nextUrl.pathname.startsWith('/api/')) {
    const nonce = newNonce();
    const embed = EMBED.exec(request.nextUrl.pathname);
    const frameAncestors = embed?.[1] === undefined ? [] : await framers(embed[1], requestId);
    policy = contentSecurityPolicy({ ...cspConfigOrNarrowest(process.env), nonce, frameAncestors });
    headers.set('x-nonce', nonce);
    headers.set('content-security-policy', policy);
  }

  const out = NextResponse.next({ request: { headers } });
  out.headers.set(REQUEST_ID_HEADER, requestId);
  if (policy !== null) {
    out.headers.set('content-security-policy', policy);
    out.headers.set('x-content-type-options', 'nosniff');
  }
  if (refreshed?.kind === 'refused') {
    out.cookies.set(REFRESH, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
  } else if (refreshed?.kind === 'token') {
    out.cookies.set(TOKEN, refreshed.token, {
      httpOnly: true, sameSite: 'strict', path: '/', maxAge: refreshed.maxAge,
      secure: request.nextUrl.protocol === 'https:',
    });
  }
  return out;
}

export const config = { matcher: ['/((?!_next/|favicon).*)'] };
