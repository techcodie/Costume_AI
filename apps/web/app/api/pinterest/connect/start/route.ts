import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../../lib/proxy';

/** The authorisation address, with a fresh one-time state. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/pinterest/connect/start');
  return NextResponse.json(result.body, { status: result.status });
}
