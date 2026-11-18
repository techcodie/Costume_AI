/**
 * A FRESH TOKEN FROM THE REFRESH COOKIE — Update 5, Prompt 6.
 *
 * The JWT lives two hours and its cookie the same; the session behind it
 * lives 30 days. When a request arrives with the refresh cookie and no token,
 * this trades the refresh for a new token at the API (`/v1/auth/refresh`),
 * sets it, and lets the request through carrying it — so the page renders
 * signed in instead of asking for a password every two hours. A refused
 * refresh (revoked, expired) clears it, and the page shows signed out.
 */
import { NextResponse, type NextRequest } from 'next/server';

const API_BASE = process.env['API_BASE_URL'] ?? 'http://localhost:3001';
const TOKEN = 'costume_token';
const REFRESH = 'costume_refresh';

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const refresh = request.cookies.get(REFRESH)?.value;
  if (request.cookies.get(TOKEN)?.value || refresh === undefined || refresh === '') return NextResponse.next();
  const upstream = await fetch(`${API_BASE}/v1/auth/refresh`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh }), cache: 'no-store',
  }).catch(() => null);
  if (upstream === null) return NextResponse.next();
  if (!upstream.ok) {
    const out = NextResponse.next();
    out.cookies.set(REFRESH, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
    return out;
  }
  const answer = await upstream.json() as { token: string; expiresInSeconds?: number };
  // The new token rides on this request too, so the page it is for renders signed in.
  request.cookies.set(TOKEN, answer.token);
  const out = NextResponse.next({ request: { headers: request.headers } });
  out.cookies.set(TOKEN, answer.token, {
    httpOnly: true, sameSite: 'strict', path: '/', maxAge: answer.expiresInSeconds ?? 7200,
    secure: request.nextUrl.protocol === 'https:',
  });
  return out;
}

export const config = { matcher: ['/((?!_next/|favicon|api/account|api/login).*)'] };
