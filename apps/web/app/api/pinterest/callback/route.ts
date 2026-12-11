import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';
import { PINTEREST_RETURN_COOKIE, pinterestReturn } from '../return';

/**
 * Where Pinterest sends the person back (PINTEREST_REDIRECT_URI). The code and
 * state go to the API with the session; the person lands on /moodboards — or on
 * the page the start route named by its fixed name (`../return.ts`) — with the
 * outcome in the URL. Neither the code nor any token is shown or logged.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const page = pinterestReturn((await cookies()).get(PINTEREST_RETURN_COOKIE)?.value) ?? '/moodboards';
  const back = (outcome: 'connected' | 'failed'): Response => {
    const response = NextResponse.redirect(new URL(`${page}?pinterest=${outcome}`, url.origin));
    // Used once: the next connect from another page goes back to its own default.
    response.cookies.set(PINTEREST_RETURN_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/api/pinterest', maxAge: 0 });
    return response;
  };
  const session = await readSession();
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (session === null || code === null || state === null) return back('failed');
  const result = await apiFetch<unknown>(session, '/v1/pinterest/connect/callback', {
    method: 'POST', body: JSON.stringify({ code, state }),
  });
  return back(result.ok ? 'connected' : 'failed');
}
