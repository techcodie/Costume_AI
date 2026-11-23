/**
 * THE SESSION'S COOKIES, SET IN ONE PLACE — Update 5, Prompt 6.
 *
 * Signing in, signing up, accepting an invitation, changing a password and
 * refreshing all answer with the API's session, and all turn it into the same
 * cookies here, so no two of them can disagree:
 *
 *   costume_token     the 2-hour JWT — maxAge is the token's own life, so a
 *                     cookie never outlives its token
 *   costume_refresh   `<session id>.<secret>`, 30 days — traded for a new
 *                     token by middleware.ts when the token has gone
 *   costume_org / costume_project   which studio and production, as long as the session
 *
 * All httpOnly (script on the page cannot read them), sameSite strict,
 * host-only, and `secure` as the API decided from the connection.
 */
import type { NextResponse } from 'next/server';

import { SESSION_COOKIE } from './api';

export const REFRESH_COOKIE = 'costume_refresh';
const THIRTY_DAYS = 30 * 24 * 60 * 60;

export interface IssuedSession {
  token?: string; refreshToken?: string; orgId?: string; projectId?: string; expiresInSeconds?: number; secure?: boolean;
}

export function setSessionCookies(response: NextResponse, answer: IssuedSession): void {
  const base = { httpOnly: true, sameSite: 'strict' as const, path: '/', secure: answer.secure === true };
  response.cookies.set(SESSION_COOKIE.token, answer.token ?? '', { ...base, maxAge: typeof answer.expiresInSeconds === 'number' ? answer.expiresInSeconds : 2 * 60 * 60 });
  if (answer.refreshToken !== undefined) response.cookies.set(REFRESH_COOKIE, answer.refreshToken, { ...base, maxAge: THIRTY_DAYS });
  if (answer.orgId !== undefined) response.cookies.set(SESSION_COOKIE.org, answer.orgId, { ...base, maxAge: THIRTY_DAYS });
  if (answer.projectId !== undefined) response.cookies.set(SESSION_COOKIE.project, answer.projectId, { ...base, maxAge: THIRTY_DAYS });
}

export function clearSessionCookies(response: NextResponse): void {
  for (const name of [SESSION_COOKIE.token, SESSION_COOKIE.org, SESSION_COOKIE.project, REFRESH_COOKIE]) {
    response.cookies.set(name, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
  }
}

/**
 * The headers the API needs to see the real connection (throttle key, `Secure`). It decides whether to believe them.
 * And the request's id (middleware.ts), so the API logs under the same one (Update 5, Prompt 19.3).
 */
export function forwardedHeaders(request: Request): Record<string, string> {
  const out: Record<string, string> = { 'content-type': 'application/json' };
  for (const h of ['x-forwarded-for', 'x-forwarded-proto', 'user-agent', 'x-request-id']) {
    const v = request.headers.get(h);
    if (v !== null) out[h] = v;
  }
  return out;
}
