/**
 * A FRESH TOKEN FROM THE REFRESH COOKIE — Update 5, Prompt 6.
 *
 * The JWT lives two hours and its cookie the same; the session behind it
 * lives 30 days. When a request arrives with the refresh cookie and no token,
 * this trades the refresh for a new token at the API (`/v1/auth/refresh`),
 * sets it, and lets the request through carrying it — so the page renders
 * signed in instead of asking for a password every two hours. A refused
 * refresh (revoked, expired) clears it, and the page shows signed out.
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
 * ── AND EVERY REQUEST'S ID — Update 5, Prompt 19.3 ──
 *
 * Every request, pages and /api/ alike, gets an id (lib/request-id.ts) on the
 * request and on the response; the API logs under the same id.
 */
import { NextResponse, type NextRequest } from 'next/server';

import { contentSecurityPolicy, cspConfigOrNarrowest, newNonce } from './lib/csp';
import { REQUEST_ID_HEADER, requestIdFor } from './lib/request-id';

const API_BASE = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
const TOKEN = 'costume_token';
const REFRESH = 'costume_refresh';
/** These set and clear the session themselves (Prompt 6); the refresh below never runs for them. */
const SESSION_ROUTES = /^\/api\/(account|login)(\/|$)/;

type Refreshed = { kind: 'token'; token: string; maxAge: number } | { kind: 'refused' } | null;

async function refreshSession(request: NextRequest, requestId: string): Promise<Refreshed> {
  const refresh = request.cookies.get(REFRESH)?.value;
  if (request.cookies.get(TOKEN)?.value || refresh === undefined || refresh === '') return null;
  const upstream = await fetch(`${API_BASE}/v1/auth/refresh`, {
    method: 'POST', headers: { 'content-type': 'application/json', [REQUEST_ID_HEADER]: requestId },
    body: JSON.stringify({ refreshToken: refresh }), cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return null;
  if (!upstream.ok) return { kind: 'refused' };
  const answer = await upstream.json() as { token: string; expiresInSeconds?: number };
  // The new token rides on this request too, so the page it is for renders signed in.
  request.cookies.set(TOKEN, answer.token);
  return { kind: 'token', token: answer.token, maxAge: answer.expiresInSeconds ?? 7200 };
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const requestId = requestIdFor(request.headers.get(REQUEST_ID_HEADER));
  const refreshed = SESSION_ROUTES.test(request.nextUrl.pathname) ? null : await refreshSession(request, requestId);

  // Copied AFTER the refresh, so a refreshed token's cookie is in the copy.
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  let policy: string | null = null;
  if (!request.nextUrl.pathname.startsWith('/api/')) {
    const nonce = newNonce();
    policy = contentSecurityPolicy({ ...cspConfigOrNarrowest(process.env), nonce });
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
