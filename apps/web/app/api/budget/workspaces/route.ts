import { NextResponse } from 'next/server';

import { apiFetch, readSession } from '../../../../lib/proxy';

/** Every production's headline budget figures, for the teacher's house directory. A thin proxy. */
export async function GET(): Promise<Response> {
  const session = await readSession();
  if (session === null) return NextResponse.json({ error: 'no session' }, { status: 401 });
  const result = await apiFetch<unknown>(session, '/v1/budget/workspaces');
  return NextResponse.json(result.body, { status: result.status });
}
