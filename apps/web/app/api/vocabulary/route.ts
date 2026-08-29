import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../lib/proxy';

/**
 * THE AUTHORED-ADDITION PATH.
 *
 * "The vocabulary grows by an authored act" was true of the function and false
 * of the product: `addTerm` had no route and no route had a proxy, so the list
 * a designer could pick from was whatever the seed put there. A controlled
 * vocabulary nobody can extend is a fixed list with a longer name for it.
 *
 * Free — a word is not a model call.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/vocabulary', {
    method: 'POST',
    body: JSON.stringify(await request.json()),
    headers: { 'content-type': 'application/json' },
  });
  return NextResponse.json(result.body, { status: result.status });
}
