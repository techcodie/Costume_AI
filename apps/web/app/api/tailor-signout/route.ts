/** Sign the workshop out of its desk: the cookie goes; the member's, if any, is untouched. */
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';

import { TAILOR_COOKIE } from '../../../lib/tailor-session';

export async function POST(): Promise<Response> {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(TAILOR_COOKIE, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
  return response;
}
