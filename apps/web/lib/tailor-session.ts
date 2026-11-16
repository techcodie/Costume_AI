/**
 * THE WORKSHOP'S SESSION (Update 3, Prompt 4b, D8 = A) — a second, separate
 * sign-in beside the member's.
 *
 * A workshop opens its desk from a link a member issued (/tailor/enter). The
 * API returns a token admitted to /v1/tailor/* and nowhere else; it lives in
 * its own httpOnly cookie, `costume_tailor`, never in the member's three. The
 * two never mix: a member page reads the member's cookies and a desk page reads
 * this one, and a browser holding only the other gets a page that says which
 * desk it is signed into (TailorShell, StatePanels).
 *
 * The token's claims are read here for display and routing only — the workshop
 * and when the session ends. The API verifies the signature, and the live link
 * behind it, on every request.
 */
import { cookies } from 'next/headers';

import { API_BASE, SESSION_COOKIE } from './api';
import type { ProxyResult } from './proxy';

export const TAILOR_COOKIE = 'costume_tailor';

export interface TailorSession {
  token: string;
  orgId: string;
  vendorId: string;
  /** Seconds since the epoch; past it the API refuses the token. */
  expiresAt: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The claims of a workshop token, unverified — see above. Null for anything that is not one. */
export function workshopClaims(token: string): Omit<TailorSession, 'token'> | null {
  const part = token.split('.')[1];
  if (part === undefined) return null;
  try {
    const claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
    const { kind, orgId, vendorId, exp } = claims;
    if (kind !== 'vendor' || typeof orgId !== 'string' || !UUID.test(orgId) || typeof vendorId !== 'string'
      || !UUID.test(vendorId) || typeof exp !== 'number') return null;
    return { orgId, vendorId, expiresAt: exp };
  } catch {
    return null;
  }
}

export async function readTailorSession(): Promise<TailorSession | null> {
  const jar = await cookies();
  const token = jar.get(TAILOR_COOKIE)?.value;
  if (token === undefined || token === '') return null;
  const claims = workshopClaims(token);
  if (claims === null || claims.expiresAt * 1000 <= Date.now()) return null;
  return { token, ...claims };
}

/** A member's cookie, present or not — for saying which desk a browser is signed into. Not a session read. */
export async function hasMemberCookie(): Promise<boolean> {
  const jar = await cookies();
  return (jar.get(SESSION_COOKIE.token)?.value ?? '') !== '';
}

/** Server-side `/v1/tailor<path>` as the workshop. Like `apiFetch`: a 5xx is returned, never thrown. */
export async function deskFetch<T>(session: TailorSession, path: string, init: RequestInit = {}): Promise<ProxyResult<T>> {
  const response = await fetch(`${API_BASE}/v1/tailor${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      authorization: `Bearer ${session.token}`,
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    cache: 'no-store',
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text === '' ? null : JSON.parse(text);
  } catch {
    body = { error: 'upstream returned a non-JSON body', detail: text.slice(0, 300) };
  }
  return { ok: response.ok, status: response.status, body: body as T };
}
