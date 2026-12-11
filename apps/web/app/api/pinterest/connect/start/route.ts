import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';
import { PINTEREST_RETURN_COOKIE, pinterestReturn } from '../../return';

/**
 * The authorisation address, with a fresh one-time state.
 *
 * `?return=board` (sir's Pinterest mood board) brings the person back to that page after Pinterest rather than to
 * /moodboards. It is one of a fixed set of names (`../../return.ts`), kept for ten minutes in a cookie only the
 * callback reads; an address is never taken from the request.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/pinterest/connect/start');
  const response = NextResponse.json(result.body, { status: result.status });
  const back = new URL(request.url).searchParams.get('return');
  if (result.ok && pinterestReturn(back) !== null && back !== null) {
    response.cookies.set(PINTEREST_RETURN_COOKIE, back, { httpOnly: true, sameSite: 'lax', path: '/api/pinterest', maxAge: 600 });
  }
  return response;
}
