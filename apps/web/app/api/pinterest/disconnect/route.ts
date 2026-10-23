import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** Delete the signed-in person's connection. */
export async function POST(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/pinterest/disconnect', { method: 'POST' });
  return NextResponse.json(result.body, { status: result.status });
}
