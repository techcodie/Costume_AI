/**
 * Server-side proxy to the Fastify API.
 *
 * The bearer token is httpOnly, so the browser cannot attach it. Every API call
 * therefore goes through a Next route handler that reads the cookie and adds
 * the Authorization and X-Org-Id headers. The token never reaches client JS.
 */
import { cookies, headers } from 'next/headers';

import { API_BASE, SESSION_COOKIE, type Session } from './api';
import { logLine } from './log';
import { REQUEST_ID_HEADER } from './request-id';

/**
 * This request's id (middleware.ts sets it on every request), or null outside
 * a request — Update 5, Prompt 19.3. Sent to the API so both tiers log the
 * same id.
 */
async function currentRequestId(): Promise<string | null> {
  try {
    return (await headers()).get(REQUEST_ID_HEADER);
  } catch {
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE.token)?.value;
  const orgId = jar.get(SESSION_COOKIE.org)?.value;
  const projectId = jar.get(SESSION_COOKIE.project)?.value;
  if (!token || !orgId || !projectId) return null;
  return { token, orgId, projectId };
}

export interface ProxyResult<T> {
  ok: boolean;
  status: number;
  body: T;
}

export async function apiFetch<T>(
  session: Session,
  path: string,
  init: RequestInit = {},
): Promise<ProxyResult<T>> {
  const requestId = await currentRequestId();
  const started = Date.now();
  // The path without its query: a query can carry what somebody typed, and a log line never does.
  const logged = { reqId: requestId, method: init.method ?? 'GET', path: path.split('?')[0] ?? path };
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        authorization: `Bearer ${session.token}`,
        'x-org-id': session.orgId,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(requestId === null ? {} : { [REQUEST_ID_HEADER]: requestId }),
      },
      cache: 'no-store',
    });
  } catch (error) {
    logLine('error', 'the API did not answer', { ...logged, status: null, ms: Date.now() - started });
    throw error;
  }
  if (response.status >= 500) logLine('error', 'the API answered with an error', { ...logged, status: response.status, ms: Date.now() - started });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text === '' ? null : JSON.parse(text);
  } catch {
    body = { error: 'upstream returned a non-JSON body', detail: text.slice(0, 300) };
  }
  return { ok: response.ok, status: response.status, body: body as T };
}

/**
 * DID THE QUERY RETURN NOTHING, OR DID IT NOT RETURN?
 *
 * Those are different facts and they were the same value. With Postgres
 * stopped, the API answers 500, `apiFetch` returns `ok: false` WITHOUT
 * throwing, and every read path treated that as "no rows" — so `/scene`
 * rendered **"NO SCRIPT YET · Upload a script to build the breakdown"** at
 * HTTP 200 while three drafts existed. A page stating, as fact, that the user
 * has no work.
 *
 * The `catch` below it was already correct and was never the problem: a
 * refused connection throws, a 500 does not.
 *
 * 5xx ONLY, deliberately. A 404 is a genuine absence and a 401 is a session
 * problem with its own panel; folding either into "unreachable" would trade
 * one wrong state for another.
 */
export function unreadable(result: { ok: boolean; status: number }): boolean {
  return !result.ok && result.status >= 500;
}

/**
 * The API being down is a STATE, not an exception to swallow.
 *
 * A catch that returns an empty list here would render an empty contact sheet —
 * visually identical to a project with no scenes, which is the confident-wrong
 * failure this codebase refuses everywhere else.
 */
export class ApiUnreachableError extends Error {
  constructor(cause: unknown) {
    super(
      'The API is not reachable. Start it with `pnpm --filter @costume/api dev`, ' +
        'or set API_BASE_URL if it is running elsewhere.',
    );
    this.name = 'ApiUnreachableError';
    this.cause = cause;
  }
}
