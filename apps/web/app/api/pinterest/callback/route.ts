import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/**
 * Where Pinterest sends the person back (PINTEREST_REDIRECT_URI). The code and
 * state go to the API with the session; the person lands on /moodboards with
 * the outcome in the URL. Neither the code nor any token is shown or logged.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const back = (outcome: 'connected' | 'failed'): Response => NextResponse.redirect(new URL(`/moodboards?pinterest=${outcome}`, url.origin));
  const session = await readSession();
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (session === null || code === null || state === null) return back('failed');
  const result = await apiFetch<unknown>(session, '/v1/pinterest/connect/callback', {
    method: 'POST', body: JSON.stringify({ code, state }),
  });
  return back(result.ok ? 'connected' : 'failed');
}
