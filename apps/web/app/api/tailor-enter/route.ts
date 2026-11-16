/**
 * THE WORKSHOP'S WAY IN, web side (Update 3, Prompt 4b, D8 = A).
 *
 * The link's token goes to POST /v1/tailor/enter; on success the workshop's
 * token is set in its own httpOnly cookie, exactly as the member's sign-in sets
 * the member's: strict, path /, the API's lifetime, and Secure when the API
 * says the connection was. Every refusal is passed on as the API said it — one
 * status and one body for every kind of wrong link.
 */
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { API_BASE } from '../../../lib/api';
import { TAILOR_COOKIE } from '../../../lib/tailor-session';

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const upstream = await fetch(`${API_BASE}/v1/tailor/enter`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      // The API's throttle and its Secure decision read these, as the member's sign-in passes them on.
      ...(request.headers.get('x-forwarded-for') === null
        ? {} : { 'x-forwarded-for': request.headers.get('x-forwarded-for') as string }),
      ...(request.headers.get('x-forwarded-proto') === null
        ? {} : { 'x-forwarded-proto': request.headers.get('x-forwarded-proto') as string }),
    },
    body: JSON.stringify({ token: input['token'] }),
  }).catch(() => null);
  if (upstream === null) {
    return NextResponse.json({ error: 'The desk could not be reached. Nothing changed — try again.' }, { status: 503 });
  }
  const answer = await upstream.json().catch(() => ({})) as {
    token?: string; workshop?: string; expiresInSeconds?: number; secure?: boolean; error?: string; retryAfterSeconds?: number;
  };
  if (!upstream.ok || typeof answer.token !== 'string') {
    // A throttled attempt says how long to wait — the one thing a refusal may add, as the member's sign-in does.
    const wait = upstream.status === 429 && typeof answer.retryAfterSeconds === 'number' ? { retryAfterSeconds: answer.retryAfterSeconds } : {};
    return NextResponse.json({ error: answer.error ?? 'This link does not open a workshop desk. Ask for a new one.', ...wait }, { status: upstream.status });
  }
  const response = NextResponse.json({ ok: true, workshop: answer.workshop ?? null });
  response.cookies.set(TAILOR_COOKIE, answer.token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: typeof answer.expiresInSeconds === 'number' ? answer.expiresInSeconds : 2 * 60 * 60,
    secure: answer.secure === true,
  });
  return response;
}
