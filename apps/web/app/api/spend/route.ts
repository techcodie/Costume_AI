import { NextResponse } from 'next/server';
import { apiFetch, readSession } from '../../../lib/proxy';

/** What this organisation has actually spent. Org-scoped: money is not per script. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/spend');
  return NextResponse.json(result.body, { status: result.status });
}
